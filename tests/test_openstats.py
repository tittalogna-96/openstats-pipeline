import io
import json
import re
import zipfile
from dataclasses import replace
from pathlib import Path

import numpy as np
import pytest
import requests

from openstats import config
from openstats.export import export, read, source
from openstats.geo import FROM_NUTS, PROVINCES, REGIONS, region_of
from openstats.http import MIN_INTERVAL, Client, SourceBlocked
from openstats.pipeline import update
from openstats.sources import MODULES, bancaditalia, eurostat, istat
from openstats.storage import Store

FULL = {i.id: i for i in config.load_catalog()}
CATALOG = {k: i for k, i in FULL.items() if not i.computed and not i.values}


def eurostat_body(geos=("IT", "DE"), extra=False):
    dims, sizes = ["freq", "geo", "time"], [1, len(geos), 3]
    if extra:
        dims, sizes = ["sex", *dims[1:]], [2, *sizes[1:]]
    return json.dumps({
        "id": dims, "size": sizes,
        "value": {"0": 134.0, "1": 134.3, "2": 136.7, "3": 61.8, "5": 62.8},
        "status": {"1": "b"},
        "dimension": {"geo": {"category": {"index": {g: n for n, g in enumerate(geos)}}},
                      "time": {"category": {"index": {"2023": 0, "2024": 1, "2025": 2}}}},
    }).encode()


ISTAT_HEAD = "DATAFLOW,FREQ,REF_AREA,DATA_TYPE,EDITION,TIME_PERIOD,OBS_VALUE,OBS_STATUS\n"


def zipped(text):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as z:
        z.writestr("20261209-TIMESERIES.csv", text)
    return buffer.getvalue()


def value(store, indicator, period):
    df = store.observations().set_index(["indicator", "geo", "period"])
    return df.loc[(indicator, "IT", period), "value"]


# ---------------------------------------------------------------- catalogo
def test_every_indicator_builds_a_request():
    for ind in CATALOG.values():
        url = MODULES[ind.source].request(ind).prepare().url
        assert ind.dataset in url
        assert ind.source != "istat" or len(url) < 350


def test_catalog_rejects_mistakes(tmp_path):
    path = tmp_path / "c.yml"
    path.write_text("countries: [IT]\nindicators:\n  - {id: x, name: X, theme: T, scope: luna, "
                    "source: istat, dataset: D, unit: u, change: points}\n")
    with pytest.raises(ValueError, match="scope"):
        config.load_catalog(path)


def test_ratios_join_two_amounts_and_are_not_downloaded(tmp_path):
    ratios = [i for i in FULL.values() if i.ratio]
    assert ratios
    for ind in ratios:
        assert len({CATALOG[p].unit for p in ind.ratio}) == 1
    client = FakeClient(None)
    assert update(ratios, Store(tmp_path / "t.db"), client) == []
    assert client.calls == []


def test_shares_of_gdp_always_have_an_amount_in_euro():
    for ind in FULL.values():
        if ind.unit == "% del PIL":
            assert "€" in FULL[ind.euro or ind.ratio[0]].unit, ind.id
        if ind.deflate:
            assert "€" in FULL[ind.deflate].unit and not FULL[ind.deflate].real


def test_totals_are_never_compared_as_averages():
    assert FULL["saldo_migratorio"].is_level and FULL["popolazione"].is_level
    assert not FULL["disoccupazione"].is_level and not FULL["paga_media"].is_level


def test_manual_values_and_declared_breaks(tmp_path):
    store = Store(tmp_path / "t.db")
    assert update([FULL["sbarchi"]], store, FakeClient(None))[0].status == "ok"
    assert value(store, "sbarchi", "2016") == 181436
    assert source(FULL["sbarchi"])["page"].startswith("https://www.interno.gov.it/")
    assert source(FULL["femminicidi"])["name"] == "ISTAT"
    assert source(FULL["femminicidi"])["data"].endswith(".pdf")
    ind = replace(CATALOG["debito_pil"], breaks={"IT": ["2025"]})
    update([ind], store, FakeClient(lambda s: eurostat_body()))
    flags = store.observations().query("indicator == 'debito_pil' and geo == 'IT'").set_index("period")["flag"]
    assert flags["2025"] == "b" and flags["2024"] == "b"


# ------------------------------------------------------------------- fonti
def test_eurostat_positions_gaps_and_flags():
    df = eurostat.parse(eurostat_body(), CATALOG["debito_pil"]).set_index(["geo", "period"])
    assert df.loc[("IT", "2025"), "value"] == 136.7
    assert df.loc[("IT", "2024"), "flag"] == "b"
    assert ("DE", "2024") not in df.index
    assert df.loc[("DE", "2025"), "value"] == 62.8


def test_eurostat_refuses_ambiguous_dimension():
    with pytest.raises(ValueError, match="sex"):
        eurostat.parse(eurostat_body(extra=True), CATALOG["debito_pil"])


def test_istat_keeps_latest_edition_not_alphabetical():
    body = ISTAT_HEAD + ("f,M,IT,UNEM_R,2026M9G1,2026-07,6.0,\n"
                         "f,M,IT,UNEM_R,2026M12G2,2026-07,6.1,p\n"
                         "f,M,IT,UNEM_R,2026M10G29,2026-07,6.2,\n")
    df = istat.parse(body.encode(), CATALOG["m_disoccupazione"])
    assert df.to_dict("records") == [{"geo": "IT", "period": "2026-07", "value": 6.1, "flag": "p"}]


def test_istat_drops_macro_areas_and_completes_autonomous_provinces():
    rows = "".join(f"f,A,{g},TFR,,2025,1.1,\n" for g in ("IT", "ITC", "ITC1", "ITC11", "ITDA", "ITD1"))
    df = istat.parse((ISTAT_HEAD + rows).encode(), CATALOG["t_fecondita"])
    assert list(df["geo"]) == ["IT", "ITC1", "ITC11", "ITD1", "ITD10"]


def test_istat_completes_autonomous_regions_from_provinces():
    rows = "".join(f"f,A,{g},TFR,,2025,1.1,\n" for g in ("IT", "ITD20", "ITC45"))
    df = istat.parse((ISTAT_HEAD + rows).encode(), CATALOG["t_fecondita"])
    assert set(df["geo"]) == {"IT", "ITC45", "ITD20", "ITD2"}


def test_istat_refuses_duplicates():
    body = ISTAT_HEAD + "f,A,IT,TFR,,2025,1.1,\nf,A,IT,TFR,,2025,1.2,\n"
    with pytest.raises(ValueError, match="generica"):
        istat.parse(body.encode(), CATALOG["t_fecondita"])


def test_bancaditalia_decimal_comma_and_dates():
    ind = CATALOG["m_debito"]
    body = zipped(f'"DATA_OSS";"ALTRA";"{ind.series}"\n"2026/10/31";"1";"3252844,3"\n"1861/12/31";"";""\n')
    df = bancaditalia.parse(body, ind)
    assert df[["period", "value"]].values.tolist() == [["2026-10", 3252844.3]]


def test_eurostat_codes_become_istat_codes():
    geos = ("IT", "ITH1", "ITI4", "ITC4C", "ITG2H", "ITG27")  # l'ultimo è un vecchio codice NUTS
    df = eurostat.parse(eurostat_body(geos), CATALOG["t_popolazione"])
    assert set(df["geo"]) <= {"IT", "ITD1"}  # eurostat_body valorizza solo i primi due territori
    assert [FROM_NUTS.get(g) for g in geos] == ["IT", "ITD1", "ITE4", "ITC45", "IT111", None]
    assert len(PROVINCES) == 107 and len(FROM_NUTS) == 1 + 21 + 107
    assert {region_of(p) for p in PROVINCES} == set(REGIONS)


def test_every_indicator_cites_a_linked_source():
    for ind in CATALOG.values():
        cited = source(ind)
        assert cited["page"].startswith("https://") and cited["dataset"] in cited["page"]
        assert cited["dataset"] in cited["data"]
        assert ind.source != "istat" or ind.category


# --------------------------------------------------------- limiti di accesso
class FakeSession:
    def __init__(self, codes):
        self.codes, self.headers, self.calls = list(codes), {}, 0

    def prepare_request(self, request):
        return request

    def send(self, request, timeout):
        self.calls += 1
        response = requests.Response()
        response.status_code = self.codes.pop(0)
        response._content = b"ok"
        return response


def make_client(path, codes):
    now = {"t": 1000.0}
    slept = []

    def sleep(seconds):
        slept.append(seconds)
        now["t"] += seconds
    client = Client(path, sleep=sleep, clock=lambda: now["t"], session=FakeSession(codes))
    return client, slept, now


def test_istat_stays_under_five_requests_a_minute(tmp_path):
    client, _, now = make_client(tmp_path, [200] * 6)
    times = []
    for _ in range(6):
        client.get("istat", None)
        times.append(now["t"])
    assert MIN_INTERVAL["istat"] > 12
    assert min(np.diff(times)) >= MIN_INTERVAL["istat"]


def test_limit_survives_restart(tmp_path):
    make_client(tmp_path, [200])[0].get("istat", None)
    client, slept, _ = make_client(tmp_path, [200])
    client.get("istat", None)
    assert slept == [MIN_INTERVAL["istat"]]


def test_block_is_never_retried(tmp_path):
    client, *_ = make_client(tmp_path, [429, 200])
    with pytest.raises(SourceBlocked):
        client.get("istat", None)
    assert client.session.calls == 1


def test_temporary_error_is_retried(tmp_path):
    client, *_ = make_client(tmp_path, [503, 200])
    assert client.get("eurostat", None) == b"ok"


# ---------------------------------------------------------------- pipeline
class FakeClient:
    def __init__(self, answer):
        self.answer, self.calls = answer, []

    def get(self, source, request):
        self.calls.append(source)
        return self.answer(source)


def test_update_scales_shares_requests_and_skips_fresh(tmp_path):
    store = Store(tmp_path / "t.db")
    rows = "".join(f"f,A,IT,{t},,2025,{v},\n" for t, v in (("TFR", 1.14), ("LIFEEXP0T", 83.7)))
    client = FakeClient(lambda s: (ISTAT_HEAD + rows).encode() if s == "istat" else eurostat_body())
    chosen = [CATALOG[i] for i in ("t_fecondita", "t_speranza_vita", "nascite")]
    assert {r.status for r in update(chosen, store, client)} == {"ok"}
    assert client.calls == ["eurostat", "istat"]  # due indicatori ISTAT, una richiesta
    assert value(store, "nascite", "2025") == pytest.approx(0.1367)
    assert value(store, "t_speranza_vita", "2025") == 83.7
    assert {r.status for r in update(chosen, store, client)} == {"recente"}


def test_failure_keeps_old_data_and_block_stops_source(tmp_path):
    store = Store(tmp_path / "t.db")
    ind = CATALOG["debito_pil"]
    update([ind], store, FakeClient(lambda s: eurostat_body()))

    def refuse(source):
        raise SourceBlocked("bloccato")
    client = FakeClient(refuse)
    results = update([ind, CATALOG["nascite"]], store, client, force=True)
    assert [r.status for r in results] == ["errore", "errore"]
    assert len(client.calls) == 1
    assert value(store, ind.id, "2025") == 136.7
    assert store.downloads().loc[ind.id, "error"] == "bloccato"


# ------------------------------------------------------------- pagina web
def test_export_keeps_published_data_when_source_fails(tmp_path):
    ind, path = CATALOG["debito_pil"], tmp_path / "data.js"
    store = Store(tmp_path / "a.db")
    update([ind], store, FakeClient(lambda s: eurostat_body()))
    assert export([ind], store, path) == 1
    first = read(path)["indicators"][0]
    assert first["series"]["IT"] == [["2023", 134.0], ["2024", 134.3, "b"], ["2025", 136.7]]

    def down(source):
        raise RuntimeError("fonte ferma")
    empty = Store(tmp_path / "b.db")  # GitHub riparte ogni volta da un database vuoto
    update([ind], empty, FakeClient(down))
    assert export([ind], empty, path) == 1
    second = read(path)["indicators"][0]
    assert second["series"] == first["series"]
    assert second["fetched"] == first["fetched"]
    assert second["error"] == "fonte ferma"


def test_every_indicator_has_a_reading_guide():
    text = (Path(__file__).parent.parent / "site" / "guide.js").read_text(encoding="utf-8")
    written = set(re.findall(r"^  (\w+): \[", text, re.M))
    # Le partenze per età e gli scenari senza migrazioni si leggono con la voce principale.
    needed = {i for i, ind in FULL.items() if ind.scope != "eta" and not i.endswith("_senza")}
    assert not {i for i in needed if not {i, i.removeprefix("t_")} & written}
    assert not {w for w in written if w not in FULL}


def test_targets_point_to_known_indicators_and_official_documents():
    text = (Path(__file__).parent.parent / "site" / "targets.js").read_text(encoding="utf-8")
    rows = [line for line in text.splitlines() if line.startswith("  { ")]
    assert len(rows) >= 15
    for row in rows:
        ids = re.findall(r"\b(?:id|t): \"(\w+)\"", row)
        assert ids and all(i in FULL for i in ids), row
        assert re.search(r'url: "https://[^"]+"', row) and 'who: "' in row and 'doc: "' in row and 'body: "' in row
        assert re.search(r'kind: "(italia|ue|legge)"', row)
        good = FULL[ids[0]].good
        assert re.search(rf'better: "{good}"', row), row
