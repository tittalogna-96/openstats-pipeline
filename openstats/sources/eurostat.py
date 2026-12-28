"""API Statistics di Eurostat, risposta in JSON-stat 2.0."""
from __future__ import annotations

import json

import numpy as np
import pandas as pd
from requests import Request

from ..geo import FROM_NUTS, PROVINCES, REGIONS, italian_only, to_nuts

BASE = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/"


def request(ind) -> Request:
    geos = ind.countries
    if ind.scope == "territori":
        geos = ["IT", *(to_nuts(c) for c in [*REGIONS, *(PROVINCES if ind.provincial else [])])]
    params = [*ind.filters.items(), *(("geo", c) for c in geos), ("freq", "A"), ("lang", "EN")]
    return Request("GET", BASE + ind.dataset, params=params)


def page(ind) -> str:
    return f"https://ec.europa.eu/eurostat/databrowser/view/{ind.dataset}/default/table?lang=en"


def parse(body: bytes, ind) -> pd.DataFrame:
    data = json.loads(body)
    dims, sizes = data["id"], data["size"]
    for dim, size in zip(dims, sizes):
        if size > 1 and dim not in ("geo", "time"):
            raise ValueError(f"filtro mancante sulla dimensione '{dim}' ({size} valori)")
    labels = {}
    for dim in ("geo", "time"):
        index = data["dimension"][dim]["category"]["index"]
        labels[dim] = index if isinstance(index, list) else sorted(index, key=index.get)
    value, status = data.get("value", {}), data.get("status", {})
    if isinstance(value, list):
        value = {str(i): v for i, v in enumerate(value)}
    rows = []
    for pos, number in value.items():
        if number is None:
            continue
        cell = dict(zip(dims, np.unravel_index(int(pos), sizes)))
        rows.append((labels["geo"][cell["geo"]], labels["time"][cell["time"]],
                     float(number), status.get(pos, "") if isinstance(status, dict) else ""))
    df = pd.DataFrame(rows, columns=["geo", "period", "value", "flag"])
    return italian_only(df, FROM_NUTS) if ind.scope == "territori" else df
