"""Confronti tra anni e formattazione all'italiana."""
from __future__ import annotations

import numpy as np
import pandas as pd


def number(value, decimals=1, sign=False) -> str:
    if value is None or pd.isna(value):
        return "n.d."
    value = round(float(value), decimals) + 0.0  # + 0.0 evita "-0,0"
    text = f"{value:{'+' if sign and value else ''},.{decimals}f}"
    return text.translate(str.maketrans(",.", ".,")).replace("-", "−")


def with_unit(value, ind) -> str:
    text = number(value, ind.decimals)
    if text == "n.d.":
        return text
    return text + ("" if ind.unit.startswith("%") else " ") + ind.unit


def change(old, new, ind) -> float:
    """Variazione tra due valori, in % oppure nell'unità dell'indicatore."""
    if pd.isna(old) or pd.isna(new):
        return np.nan
    if ind.change == "percent":
        return (new / old - 1) * 100 if old else np.nan
    return new - old


def change_unit(ind) -> str:
    if ind.change == "percent":
        return "%"
    return " p.p." if ind.unit.startswith("%") else f" {ind.unit}"


def change_text(delta, ind) -> str:
    if pd.isna(delta):
        return "n.d."
    return number(delta, 1 if ind.change == "percent" else ind.decimals, sign=True) + change_unit(ind)


def verdict(delta, ind) -> str:
    """Giudizio basato sul valore arrotondato, cioè su quello che si legge a schermo."""
    if pd.isna(delta):
        return "n.d."
    delta = round(delta, 1 if ind.change == "percent" else ind.decimals)
    if delta == 0:
        return "Stabile"
    if ind.good == "neutral":
        return "In aumento" if delta > 0 else "In calo"
    return "Migliora" if (delta > 0) == (ind.good == "up") else "Peggiora"


def series(obs: pd.DataFrame, indicator: str, geo: str = "IT") -> pd.Series:
    df = obs[(obs["indicator"] == indicator) & (obs["geo"] == geo)]
    return df.set_index("period")["value"].sort_index()


def wide(obs: pd.DataFrame, indicator: str, geos=None) -> pd.DataFrame:
    df = obs[obs["indicator"] == indicator]
    if geos is not None:
        df = df[df["geo"].isin(geos)]
    return df.pivot(index="period", columns="geo", values="value").sort_index()


def breaks(obs: pd.DataFrame, indicator: str, start: str, end: str, geos=("IT",)) -> dict:
    """Interruzioni metodologiche dopo start e fino a end: rendono i valori meno confrontabili."""
    df = obs[(obs["indicator"] == indicator) & obs["geo"].isin(geos)
             & (obs["period"] > start) & (obs["period"] <= end) & obs["flag"].str.contains("b")]
    return df.groupby("geo")["period"].apply(list).to_dict()


def yearly_growth(s: pd.Series, ind) -> pd.Series:
    """Variazione sull'anno prima; se quell'anno manca non viene calcolata."""
    previous = [s.get(str(int(p) - 1), np.nan) for p in s.index]
    return pd.Series([change(o, n, ind) for o, n in zip(previous, s)], index=s.index).dropna()


def average_growth(old, new, years: int) -> float:
    """Tasso medio annuo composto (CAGR), in %."""
    if years <= 0 or pd.isna(old) or pd.isna(new) or old <= 0 or new <= 0:
        return np.nan
    return ((new / old) ** (1 / years) - 1) * 100


def rebase(df: pd.DataFrame) -> tuple[pd.DataFrame, str]:
    """Indice 100 nel primo periodo disponibile per tutte le colonne."""
    complete = df.dropna()
    if complete.empty:
        return df.iloc[0:0], ""
    base = complete.index[0]
    return df.loc[base:] / df.loc[base] * 100, base


def compare_years(obs: pd.DataFrame, catalog, year_a: str, year_b: str) -> pd.DataFrame:
    rows = []
    for ind in catalog:
        s = series(obs, ind.id)
        a, b = s.get(year_a, np.nan), s.get(year_b, np.nan)
        delta = change(a, b, ind)
        rows.append({
            "Tema": ind.theme, "Indicatore": ind.name,
            year_a: with_unit(a, ind), year_b: with_unit(b, ind),
            "Variazione": change_text(delta, ind), "Lettura": verdict(delta, ind),
            "Metodo cambiato": "Sì" if breaks(obs, ind.id, year_a, year_b) else "",
        })
    return pd.DataFrame(rows)
