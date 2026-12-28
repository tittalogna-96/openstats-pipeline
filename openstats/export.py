"""Prepara site/data.js, il file letto dalla pagina web."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from .geo import COUNTRIES, REGIONS

PREFIX = "window.OPENSTATS = "


def read(path: Path) -> dict:
    if not Path(path).exists():
        return {"indicators": []}
    return json.loads(Path(path).read_text(encoding="utf-8").removeprefix(PREFIX).rstrip().rstrip(";"))


def export(catalog, store, path: Path) -> int:
    """Scrive i dati; se una fonte non ha risposto conserva quelli pubblicati prima."""
    path = Path(path)
    previous = {i["id"]: i for i in read(path)["indicators"]}
    obs, downloads = store.observations(), store.downloads()
    indicators = []
    for ind in catalog:
        old = previous.get(ind.id, {})
        info = downloads.loc[ind.id] if ind.id in downloads.index else {"fetched_at": None, "error": ""}
        series = {}
        for geo, group in obs[obs["indicator"] == ind.id].groupby("geo"):
            series[geo] = [[p, round(v, 6), f] if f else [p, round(v, 6)]
                           for p, v, f in zip(group["period"], group["value"], group["flag"])]
        indicators.append({
            "id": ind.id, "name": ind.name, "theme": ind.theme, "scope": ind.scope,
            "source": ind.source_name, "dataset": ind.dataset, "unit": ind.unit, "decimals": ind.decimals,
            "change": ind.change, "good": ind.good, "note": ind.note, "level": ind.is_level,
            "fetched": (info["fetched_at"] if series else None) or old.get("fetched"),
            "error": info["error"], "series": series or old.get("series", {}),
        })
    data = {"generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "countries": list(catalog[0].countries), "regions": list(REGIONS),
            "names": COUNTRIES | REGIONS, "indicators": indicators}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(PREFIX + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    return sum(bool(i["series"]) for i in indicators)
