"""Interfaccia grafica: streamlit run app.py"""
from __future__ import annotations

import io
from datetime import datetime

import pandas as pd
import streamlit as st

from openstats import analysis as an
from openstats import charts
from openstats.config import DATABASE, load_catalog
from openstats.geo import REGIONS, geo_name
from openstats.pipeline import update
from openstats.storage import Store

st.set_page_config(page_title="Statistiche Italia", page_icon=":material/monitoring:", layout="wide")

# Valori più piccoli e nomi che vanno a capo, così nelle schede non viene troncato nulla.
st.html("<style>[data-testid='stMetricValue'] {font-size: 1.7rem} "
        "[data-testid='stMetricLabel'] * {white-space: normal !important; overflow: visible}</style>")

catalog = load_catalog()
by_id = {i.id: i for i in catalog}
store = Store(DATABASE)
theme = charts.DARK if st.context.theme.type == "dark" else charts.LIGHT


@st.cache_data(show_spinner=False)
def load(version: float) -> pd.DataFrame:
    return store.observations()


obs = load(DATABASE.stat().st_mtime)
downloads = store.downloads()
available = set(obs["indicator"])


def pick(scope: str) -> list:
    return [i for i in catalog if i.scope == scope and i.id in available]


def label(indicator_id: str) -> str:
    return f"{by_id[indicator_id].theme} · {by_id[indicator_id].name}"


def show(fig, key: str) -> None:
    st.plotly_chart(fig, key=key, theme=None, config=charts.CONFIG)


def local_time(utc, pattern: str) -> str:
    return datetime.fromisoformat(utc).astimezone().strftime(pattern) if pd.notna(utc) else "mai"


def source_line(ind) -> None:
    when = local_time(downloads.loc[ind.id, "fetched_at"], "%d/%m/%Y")
    st.caption(f"Fonte: {ind.source_name}, dataset `{ind.dataset}`, scaricato il {when}. {ind.note}")


def warn_breaks(ind, start: str, end: str, geos=("IT",)) -> None:
    found = an.breaks(obs, ind.id, start, end, geos)
    if found:
        text = "; ".join(f"{geo_name(g)} {', '.join(p)}" for g, p in found.items())
        st.warning(f"La fonte segnala un cambio di metodo nella serie ({text}): "
                   "confronta con cautela i valori prima e dopo.", icon=":material/warning:")


def table(df: pd.DataFrame, ind) -> None:
    with st.expander("Vedi i dati in tabella"):
        shown = df.rename(columns=geo_name).iloc[::-1]
        shown.index.name = "Periodo"
        st.dataframe(shown.map(lambda v: an.number(v, ind.decimals)))


# --------------------------------------------------------------------- pagine
def overview() -> None:
    st.header("Panoramica")
    st.caption("Ultimo dato disponibile per l'Italia, variazione sull'anno precedente e andamento degli ultimi 15 anni.")
    items = pick("europa")
    for topic in dict.fromkeys(i.theme for i in items):
        st.subheader(topic)
        group = [i for i in items if i.theme == topic]
        for start in range(0, len(group), 3):
            for col, ind in zip(st.columns(3), group[start:start + 3]):
                s = an.series(obs, ind.id)
                year = s.index[-1]
                previous = str(int(year) - 1)
                delta = an.change(s.get(previous, float("nan")), s.iloc[-1], ind)
                same = an.verdict(delta, ind) in ("Stabile", "n.d.")
                col.metric(
                    f"{ind.name} ({year})", an.with_unit(s.iloc[-1], ind),
                    None if pd.isna(delta) else f"{an.change_text(delta, ind)} sul {previous}".replace("−", "-"),
                    delta_color="off" if same or ind.good == "neutral" else "normal" if ind.good == "up" else "inverse",
                    delta_arrow="off" if same else "auto",
                    border=True, chart_data=s.tail(15).tolist(), chart_type="line",
                    help=f"{ind.note} Fonte: {ind.source_name}, {ind.dataset}.".strip(), height="stretch")
    st.caption("Verde = miglioramento, rosso = peggioramento, grigio = nessun giudizio (per esempio la popolazione).")


def compare() -> None:
    st.header("Confronto tra anni")
    items = pick("europa")
    years = sorted(obs[obs["indicator"].isin([i.id for i in items]) & (obs["geo"] == "IT")]["period"].unique())
    # Anno più recente con quasi tutti gli indicatori: alcuni escono con ritardo.
    counts = obs[(obs["geo"] == "IT") & obs["indicator"].isin([i.id for i in items])].groupby("period").size()
    last = counts[counts >= 0.8 * counts.max()].index.max()
    ten = str(int(last) - 10)
    left, right, _ = st.columns([1, 1, 2])
    a = left.selectbox("Anno di partenza", years, index=years.index(ten) if ten in years else 0)
    b = right.selectbox("Anno di arrivo", years, index=years.index(last))
    if a >= b:
        st.info("Scegli un anno di arrivo successivo a quello di partenza.")
        return
    result = an.compare_years(obs, items, a, b)
    counted = result["Lettura"].value_counts()
    st.markdown(f"Tra **{a}** e **{b}**: {counted.get('Migliora', 0)} indicatori migliorano, "
                f"{counted.get('Peggiora', 0)} peggiorano, {counted.get('Stabile', 0)} sono stabili. "
                "Gli altri non hanno una direzione buona o cattiva, oppure manca il dato di uno dei due anni.")
    st.dataframe(result, hide_index=True, height=35 * (len(result) + 1) + 3)

    st.subheader("Dettaglio di un indicatore")
    ids = [i.id for i in items]
    ind = by_id[st.selectbox("Indicatore", ids, format_func=label, key="cmp_ind",
                             index=ids.index("pil_reale") if "pil_reale" in ids else 0)]
    s = an.series(obs, ind.id).loc[a:b]
    if len(s) < 2:
        st.info("Dati insufficienti per questo indicatore nel periodo scelto.")
        return
    old, new = s.get(a, float("nan")), s.get(b, float("nan"))
    delta = an.change(old, new, ind)
    cols = st.columns(4)
    cols[0].metric(a, an.with_unit(old, ind), border=True)
    cols[1].metric(b, an.with_unit(new, ind), border=True)
    cols[2].metric("Variazione", an.change_text(delta, ind), border=True)
    if ind.change == "percent":
        cagr = an.average_growth(old, new, int(b) - int(a))
        cols[3].metric("Media annua", "n.d." if pd.isna(cagr) else an.number(cagr, 1, True) + "%", border=True,
                       help="Tasso di crescita medio annuo composto.")
    else:
        cols[3].metric("Lettura", an.verdict(delta, ind), border=True)
    warn_breaks(ind, a, b)
    df = s.to_frame("IT")
    show(charts.lines(df, theme, ind.unit, ind.decimals, ["IT"], marks=(a, b)), "cmp_line")
    st.markdown("**Variazione anno su anno**")
    show(charts.changes(an.yearly_growth(s, ind), theme, ind), "cmp_bar")
    source_line(ind)
    table(df, ind)


def europe() -> None:
    st.header("Italia ed Europa")
    items = pick("europa")
    codes = list(items[0].countries)
    left, mid, right = st.columns([2, 2, 1])
    ind = by_id[left.selectbox("Indicatore", [i.id for i in items], format_func=label)]
    chosen = mid.multiselect("Territori", codes, default=codes, format_func=geo_name)
    if not chosen:
        st.info("Scegli almeno un territorio.")
        return
    full = an.wide(obs, ind.id)
    df = full[[c for c in codes if c in chosen and c in full]].dropna(how="all")
    if df.empty:
        st.info("Nessun dato per i territori scelti.")
        return
    years = list(df.index)
    begin = right.selectbox("Dal", years[:-1] or years, index=max(0, len(years) - 21))
    df = df.loc[begin:]
    warn_breaks(ind, begin, df.index[-1], df.columns)

    shown, unit, decimals = df, ind.unit, ind.decimals
    if ind.is_level and st.toggle("Mostra come indice base 100", value=True,
                                  help="I Paesi hanno dimensioni diverse: l'indice confronta la crescita, non la grandezza."):
        shown, base = an.rebase(df)
        if not base:
            st.info("I territori scelti non hanno anni in comune: togline uno.")
            return
        unit, decimals = f"indice, {base} = 100", 1
    show(charts.lines(shown, theme, unit, decimals, codes), "eu_line")

    common = shown.dropna()
    if len(shown.columns) > 1 and not common.empty:
        st.subheader(f"Classifica {common.index[-1]}")
        show(charts.ranking(common.iloc[-1], theme, unit, decimals), "eu_rank")
    source_line(ind)
    table(df, ind)


def regions() -> None:
    st.header("Regioni")
    items = pick("regioni")
    if not items:
        st.info("Nessun dato regionale: premi **Aggiorna dati**.")
        return
    left, mid, right = st.columns([2, 1, 1])
    ind = by_id[left.selectbox("Indicatore", [i.id for i in items], format_func=label)]
    df = an.wide(obs, ind.id, ["IT", *REGIONS])
    years = list(df.index)
    if len(years) < 2:
        st.info("Serve almeno un secondo anno per il confronto.")
        return
    a = mid.selectbox("Confronta con", years[:-1], index=max(0, len(years) - 11))
    later = [y for y in years if y > a]
    b = right.selectbox("Anno", later, index=len(later) - 1)
    show(charts.ranking(df.loc[b], theme, ind.unit, ind.decimals), "reg_rank")

    st.subheader("Andamento nel tempo")
    # Quattro linee al massimo: Italia più tre regioni.
    chosen = st.multiselect("Regioni da confrontare con l'Italia", list(REGIONS), default=["ITC4", "ITF3"],
                            placeholder="Scegli fino a tre regioni", format_func=geo_name, max_selections=3)
    order = ["IT", *chosen]
    show(charts.lines(df[[c for c in order if c in df]], theme, ind.unit, ind.decimals, order), "reg_line")

    st.subheader(f"Variazione {a} - {b}")
    deltas = pd.DataFrame({
        "Territorio": [geo_name(g) for g in df.columns],
        a: [an.number(v, ind.decimals) for v in df.loc[a]],
        b: [an.number(v, ind.decimals) for v in df.loc[b]],
        "Variazione": [an.change_text(an.change(x, y, ind), ind) for x, y in zip(df.loc[a], df.loc[b])],
        "Lettura": [an.verdict(an.change(x, y, ind), ind) for x, y in zip(df.loc[a], df.loc[b])],
    })
    st.dataframe(deltas, hide_index=True, height=35 * (len(deltas) + 1) + 3)
    source_line(ind)


def monthly() -> None:
    st.header("Dati mensili")
    items = pick("mensile")
    if not items:
        st.info("Nessun dato mensile: premi **Aggiorna dati**.")
        return
    left, right, _ = st.columns([2, 1, 1])
    ind = by_id[left.selectbox("Indicatore", [i.id for i in items], format_func=label)]
    span = right.selectbox("Periodo", [5, 10, 20, None], index=1,
                           format_func=lambda n: f"Ultimi {n} anni" if n else "Tutta la serie")
    s = an.series(obs, ind.id)
    last = s.index[-1]
    ago = f"{int(last[:4]) - 1}{last[4:]}"
    delta = an.change(s.get(ago, float("nan")), s.iloc[-1], ind)
    cols = st.columns(4)
    cols[0].metric(f"{last[5:]}/{last[:4]}", an.with_unit(s.iloc[-1], ind), border=True)
    cols[1].metric("Stesso mese dell'anno prima", an.with_unit(s.get(ago), ind), border=True)
    cols[2].metric("Variazione in 12 mesi", an.change_text(delta, ind), border=True)
    df = (s.tail(span * 12) if span else s).to_frame("IT")
    show(charts.lines(df, theme, ind.unit, ind.decimals, ["IT"]), "month_line")
    source_line(ind)
    table(df, ind)


def data() -> None:
    st.header("Dati ed esportazione")
    ids = st.multiselect("Indicatori", [i.id for i in catalog if i.id in available], placeholder="Tutti",
                         format_func=lambda x: f"{label(x)} ({by_id[x].scope})")
    df = obs[obs["indicator"].isin(ids)] if ids else obs
    out = pd.DataFrame({
        "Tema": df["indicator"].map(lambda x: by_id[x].theme if x in by_id else ""),
        "Indicatore": df["indicator"].map(lambda x: by_id[x].name if x in by_id else x),
        "Territorio": df["geo"].map(geo_name), "Periodo": df["period"], "Valore": df["value"].round(6),
        "Unità": df["indicator"].map(lambda x: by_id[x].unit if x in by_id else ""),
        "Nota": df["flag"],
        "Fonte": df["indicator"].map(lambda x: f"{by_id[x].source_name}, {by_id[x].dataset}" if x in by_id else ""),
    })
    st.caption(f"{an.number(len(out), 0)} valori. Nota: b = cambio di metodo, p = provvisorio, e = stima, d = definizione diversa.")
    left, right, _ = st.columns([1, 1, 3])
    left.download_button("Scarica CSV", out.to_csv(index=False, sep=";", decimal=",").encode("utf-8-sig"),
                         "openstats.csv", "text/csv", icon=":material/download:")

    def excel() -> bytes:
        buffer = io.BytesIO()
        out.to_excel(buffer, index=False, sheet_name="Dati")
        return buffer.getvalue()

    right.download_button("Scarica Excel", excel, "openstats.xlsx", icon=":material/download:", on_click="ignore")
    st.dataframe(out.head(1000), hide_index=True)

    st.subheader("Stato delle fonti")
    status = pd.DataFrame([{
        "Indicatore": f"{i.name} ({i.scope})", "Fonte": i.source_name, "Dataset": i.dataset,
        "Ultimo download": local_time(downloads["fetched_at"].get(i.id), "%d/%m/%Y %H:%M"),
        "Errore": downloads["error"].get(i.id, ""),
    } for i in catalog])
    st.dataframe(status, hide_index=True)


# ------------------------------------------------------- barra laterale e menu
with st.sidebar:
    st.markdown("### Statistiche Italia")
    if st.button("Aggiorna dati", type="primary", icon=":material/refresh:", width="stretch",
                 help="Riscarica gli indicatori più vecchi di 12 ore. ISTAT ammette 5 richieste "
                      "al minuto, quindi serve circa un minuto e mezzo."):
        bar = st.progress(0.0)
        results = update(catalog, store, progress=lambda share, ind: bar.progress(
            share, f"{ind.source_name}: {ind.name}" if ind else "Fatto"))
        st.session_state["results"] = results
        st.rerun()
    if results := st.session_state.get("results"):
        errors = [r for r in results if r.status == "errore"]
        done = sum(r.status == "ok" for r in results)
        if errors:
            st.warning(f"{done} indicatori aggiornati, {len(errors)} con errori. I dati precedenti sono intatti.")
            with st.expander("Dettagli"):
                for r in errors:
                    st.markdown(f"**{by_id[r.indicator].name}**: {r.message}")
        else:
            st.success(f"{done} indicatori aggiornati." if done else "I dati sono già aggiornati.")
    fetched = downloads["fetched_at"].dropna()
    if len(fetched):
        st.caption("Ultimo download: " + local_time(fetched.max(), "%d/%m/%Y %H:%M"))
    st.caption("Fonti: ISTAT, Banca d'Italia, Eurostat.")

if not pick("europa"):
    st.header("Statistiche Italia")
    st.info("Non ci sono ancora dati. Premi **Aggiorna dati** nella barra a sinistra: "
            "il primo download richiede circa due minuti.")
    st.stop()

st.navigation([
    st.Page(overview, title="Panoramica", icon=":material/dashboard:", default=True),
    st.Page(compare, title="Confronto tra anni", icon=":material/compare_arrows:", url_path="confronto"),
    st.Page(europe, title="Italia ed Europa", icon=":material/public:", url_path="europa"),
    st.Page(regions, title="Regioni", icon=":material/map:", url_path="regioni"),
    st.Page(monthly, title="Dati mensili", icon=":material/calendar_month:", url_path="mensili"),
    st.Page(data, title="Dati ed esportazione", icon=":material/table:", url_path="dati"),
]).run()
