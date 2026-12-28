"""Web service SDMX di ISTAT, risposta in CSV.

Attenzione: oltre 5 richieste al minuto ISTAT blocca l'IP per 1-2 giorni.
Il rispetto del limite è in openstats/http.py.
"""
from __future__ import annotations

import io
import re

import pandas as pd
from requests import Request

from ..geo import italian_only

BASE = "https://esploradati.istat.it/SDMXWS/rest/data/"


def request(ind) -> Request:
    return Request("GET", f"{BASE}{ind.dataset}/{ind.key}",
                   headers={"Accept": "application/vnd.sdmx.data+csv;version=1.0.0"})


def page(ind) -> str:
    """Tabella del dataset su IstatData."""
    scheme, _, path = ind.category.partition("/")
    return (f"https://esploradati.istat.it/databrowser/#/it/dw/categories/IT1,{scheme},1.0/{path}"
            f"/IT1,{ind.dataset},1.0")


def _edition_order(edition: str) -> tuple:
    """'2026M10G1' -> (2026, 10, 1): in ordine alfabetico M10 verrebbe prima di M9."""
    return tuple(int(n) for n in re.findall(r"\d+", edition))


def parse(body: bytes, ind) -> pd.DataFrame:
    df = pd.read_csv(io.BytesIO(body), dtype=str, keep_default_na=False)
    for column, wanted in ind.filters.items():
        df = df[df[column] == wanted]
    if "EDITION" in df and not df.empty:
        # ISTAT conserva anche le stime superate: si tiene solo l'ultima edizione.
        df = df[df["EDITION"] == max(df["EDITION"].unique(), key=_edition_order)]
    out = pd.DataFrame({
        "geo": df["REF_AREA"], "period": df["TIME_PERIOD"],
        "value": pd.to_numeric(df["OBS_VALUE"], errors="coerce"),
        "flag": df["OBS_STATUS"] if "OBS_STATUS" in df else "",
    }).dropna(subset=["value"])
    out = italian_only(out)
    if out.duplicated(["geo", "period"]).any():
        raise ValueError("più valori per lo stesso anno e territorio: chiave SDMX troppo generica")
    return out
