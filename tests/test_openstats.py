import io
import json
import zipfile

import numpy as np
import pandas as pd
import pytest
import requests

from openstats import analysis as an
from openstats import config
from openstats.http import MIN_INTERVAL, Client, SourceBlocked
from openstats.pipeline import update
from openstats.sources import MODULES, bancaditalia, eurostat, istat
from openstats.storage import Store

CATALOG = {i.id: i for i in config.load_catalog()}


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


# ---------------------------------------------------------------- catalogo
def test_every_indicator_builds_a_request():
    for ind in CATALOG.values():
        url = MODULES[ind.source].request(ind).prepare().url
        assert ind.dataset in url
        assert len(url) < 350


def test_catalog_rejects_mistakes(tmp_path):
    path = tmp_path / "c.yml"
    path.write_text("countries: [IT]\nindicators:\n  - {id: x, name: X, theme: T, scope: luna, "
                    "source: istat, dataset: D, unit: u, change: points}\n")
    with pytest.raises(ValueError, match="scope"):
        config.load_catalog(path)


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


def test_istat_drops_provinces_and_macro_areas():
    rows = "".join(f"f,A,{g},TFR,,2025,1.1,\n" for g in ("IT", "ITC", "ITC1", "ITC11", "ITDA", "ITD1"))
    df = istat.parse((ISTAT_HEAD + rows).encode(), CATALOG["reg_fecondita"])
    assert list(df["geo"]) == ["IT", "ITC1", "ITD1"]


def test_istat_refuses_duplicates():
    body = ISTAT_HEAD + "f,A,IT,TFR,,2025,1.1,\nf,A,IT,TFR,,2025,1.2,\n"
    with pytest.raises(ValueError, match="generica"):
        istat.parse(body.encode(), CATALOG["reg_fecondita"])


def test_bancaditalia_decimal_comma_and_dates():
    ind = CATALOG["m_debito"]
    body = zipped(f'"DATA_OSS";"ALTRA";"{ind.series}"\n"2026/10/31";"1";"3252844,3"\n"1861/12/31";"";""\n')
    df = bancaditalia.parse(body, ind)
    assert df[["period", "value"]].values.tolist() == [["2026-10", 3252844.3]]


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
    chosen = [CATALOG[i] for i in ("reg_fecondita", "reg_speranza_vita", "nascite")]
    assert {r.status for r in update(chosen, store, client)} == {"ok"}
    assert client.calls == ["eurostat", "istat"]  # due indicatori ISTAT, una richiesta
    obs = store.observations()
    assert an.series(obs, "nascite")["2025"] == pytest.approx(0.1367)
    assert an.series(obs, "reg_speranza_vita")["2025"] == 83.7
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
    assert an.series(store.observations(), ind.id)["2025"] == 136.7
    assert store.downloads().loc[ind.id, "error"] == "bloccato"


# ----------------------------------------------------------------- analisi
def test_italian_numbers():
    assert an.number(1234567.891, 2) == "1.234.567,89"
    assert an.number(-0.04, 1, sign=True) == "0,0"
    assert an.number(2.4, 1, sign=True) == "+2,4"
    assert an.number(None) == "n.d."


def test_change_percent_points_and_verdict():
    births, debt = CATALOG["nascite"], CATALOG["debito_pil"]
    assert an.change(400, 300, births) == -25
    delta = an.change(134.3, 136.7, debt)
    assert an.change_text(delta, debt) == "+2,4 p.p."
    assert an.verdict(delta, debt) == "Peggiora"
    assert an.verdict(0.04, debt) == "Stabile"
    assert an.verdict(-3, births) == "In calo"


def test_yearly_growth_skips_missing_years():
    s = pd.Series([1.0, 2.0, 5.0], index=["2019", "2020", "2022"])
    assert an.yearly_growth(s, CATALOG["debito_pil"]).to_dict() == {"2020": 1.0}


def test_average_growth_and_rebase():
    assert an.average_growth(100, 121, 2) == pytest.approx(10)
    df = pd.DataFrame({"IT": [50, 100, 110], "DE": [np.nan, 200, 210]}, index=["2000", "2001", "2002"])
    rebased, base = an.rebase(df)
    assert base == "2001"
    assert rebased.loc["2002"].tolist() == pytest.approx([110, 105])


def test_break_counts_only_inside_period():
    obs = pd.DataFrame([("x", "IT", "2018", 1.0, "b"), ("x", "IT", "2020", 1.0, "bep")],
                       columns=["indicator", "geo", "period", "value", "flag"])
    assert an.breaks(obs, "x", "2018", "2019") == {}
    assert an.breaks(obs, "x", "2017", "2021") == {"IT": ["2018", "2020"]}


# ------------------------------------------------------------- interfaccia
def test_app_starts_empty_and_with_data(tmp_path, monkeypatch):
    from streamlit.testing.v1 import AppTest
    monkeypatch.setattr(config, "DATABASE", tmp_path / "app.db")
    app = str(config.ROOT / "app.py")
    empty = AppTest.from_file(app, default_timeout=30).run()
    assert not empty.exception
    assert "Non ci sono ancora dati" in empty.info[0].value
    update([CATALOG["debito_pil"]], Store(tmp_path / "app.db"), FakeClient(lambda s: eurostat_body()))
    full = AppTest.from_file(app, default_timeout=30).run()
    assert not full.exception
    assert full.metric[0].value == "136,7% del PIL"
    assert full.metric[0].delta == "+2,4 p.p. sul 2024"
