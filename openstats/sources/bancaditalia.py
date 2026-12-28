"""Export della Base Dati Statistica (BDS) di Banca d'Italia: uno zip con un CSV per tavola."""
from __future__ import annotations

import io
import zipfile

import pandas as pd
from requests import Request

BASE = "https://a2a.bancaditalia.it/infostat/dataservices/export/IT/CSV/DATA/CUBE/BANKITALIA/DIFF/"


def request(ind) -> Request:
    return Request("GET", BASE + ind.dataset)


def page(ind) -> str:
    return ("https://infostat.bancaditalia.it/inquiry/home?spyglass/taxo:CUBESET=&ITEMSELEZ="
            f"{ind.dataset}:true&OPEN=true/&ep:LC=IT&COMM=BANKITALIA&ENV=LIVE&CTX=DIFF&IDX=2&/view:CUBEIDS={ind.dataset}")


def parse(body: bytes, ind) -> pd.DataFrame:
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        name = next(n for n in archive.namelist() if n.lower().endswith(".csv"))
        df = pd.read_csv(io.BytesIO(archive.read(name)), sep=";", dtype=str, encoding="utf-8-sig")
    if ind.series not in df:
        raise ValueError(f"serie {ind.series} assente nella tavola {ind.dataset}")
    length = 7 if ind.scope == "mensile" else 4  # 2026/10/31 -> 2026-10 oppure 2026
    out = pd.DataFrame({
        "geo": "IT",
        "period": df["DATA_OSS"].str.replace("/", "-").str[:length],
        "value": pd.to_numeric(df[ind.series].str.replace(",", "."), errors="coerce"),
        "flag": "",
    })
    return out.dropna(subset=["value"]).reset_index(drop=True)
