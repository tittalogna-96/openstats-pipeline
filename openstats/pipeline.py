"""Aggiornamento: scarica, interpreta e salva gli indicatori del catalogo."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import pandas as pd

from .http import Client, SourceBlocked
from .sources import MODULES
from .storage import Store

FRESH = timedelta(hours=12)


@dataclass
class Result:
    indicator: str
    status: str  # ok | recente | errore
    message: str = ""


def _is_fresh(downloads: pd.DataFrame, indicator: str) -> bool:
    if indicator not in downloads.index:
        return False
    row = downloads.loc[indicator]
    if row["error"] or not row["fetched_at"]:
        return False
    return datetime.now(timezone.utc) - datetime.fromisoformat(row["fetched_at"]) < FRESH


def update(catalog, store: Store, client: Client | None = None, force=False, progress=None) -> list[Result]:
    """Aggiorna gli indicatori. Un errore su uno non ferma gli altri e non cancella dati."""
    client = client or Client(store.path.parent)
    downloads = store.downloads()
    # Prima le fonti veloci, poi ISTAT che richiede attese.
    queue = sorted((i for i in catalog if not i.computed), key=lambda i: i.source == "istat")
    bodies: dict[str, bytes | Exception] = {}
    blocked: dict[str, str] = {}
    results = []

    def fetch(ind) -> bytes:
        """Una sola richiesta per indirizzo, anche se fallisce o se serve a più indicatori."""
        request = MODULES[ind.source].request(ind)
        url = request.prepare().url
        if ind.source in blocked:
            raise RuntimeError(blocked[ind.source])
        if url not in bodies:
            try:
                bodies[url] = client.get(ind.source, request)
            except Exception as exc:
                bodies[url] = exc
        if isinstance(bodies[url], Exception):
            raise bodies[url]
        return bodies[url]

    for number, ind in enumerate(queue):
        if progress:
            progress(number / len(queue), ind)
        if not force and _is_fresh(downloads, ind.id):
            results.append(Result(ind.id, "recente"))
            continue
        if ind.values:
            manual = [("IT", str(year), float(value), "") for year, value in ind.values.items()]
            store.replace(ind.id, pd.DataFrame(manual, columns=["geo", "period", "value", "flag"]), ind.link)
            results.append(Result(ind.id, "ok", "dati inseriti a mano"))
            continue
        module = MODULES[ind.source]
        url = module.request(ind).prepare().url
        try:
            df = module.parse(fetch(ind), ind)
            for geo, years in ind.breaks.items():
                noted = (df["geo"] == geo) & df["period"].isin(years) & ~df["flag"].str.contains("b")
                df.loc[noted, "flag"] += "b"
            if df.empty or "IT" not in set(df["geo"]):
                raise ValueError("la fonte non ha restituito dati per l'Italia")
            store.replace(ind.id, df.assign(value=df["value"] * ind.scale), url)
            results.append(Result(ind.id, "ok", f"{len(df)} valori"))
        except Exception as exc:
            if isinstance(exc, SourceBlocked):
                blocked[ind.source] = str(exc)
            store.record_error(ind.id, url, str(exc))
            results.append(Result(ind.id, "errore", str(exc)))
    if progress:
        progress(1.0, None)
    return results
