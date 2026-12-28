"""Lettura e controllo del catalogo indicators.yml."""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "indicators.yml"
DATABASE = ROOT / "data" / "openstats.db"
SITE_DATA = ROOT / "site" / "data.js"

SOURCES = {"eurostat": "Eurostat", "istat": "ISTAT", "bancaditalia": "Banca d'Italia"}
_ALLOWED = {
    "scope": {"europa", "territori", "mensile", "importi"},
    "source": set(SOURCES),
    "change": {"percent", "points"},
}


@dataclass(frozen=True)
class Indicator:
    id: str
    name: str
    theme: str
    scope: str
    unit: str
    change: str
    source: str = ""
    dataset: str = ""
    ratio: tuple = ()  # (numeratore, denominatore): calcolato, non scaricato
    group: str = ""  # importi: funzione, dettaglio, spesa, investimento, entrata
    parent: str = ""  # importi di dettaglio: la funzione che li contiene
    good: str | float = "neutral"
    decimals: int = 1
    scale: float = 1.0
    filters: dict = field(default_factory=dict)
    key: str = ""
    series: str = ""
    note: str = ""
    why: str = ""  # criterio di valutazione, mostrato nella pagina
    category: str = ""  # istat: percorso del dataset su IstatData, per il link
    provincial: bool = False  # eurostat: chiedere anche le province
    comparable: bool = False  # True se i livelli sono confrontabili tra Paesi
    countries: tuple = ()

    @property
    def source_name(self) -> str:
        return SOURCES.get(self.source, "")

    @property
    def is_level(self) -> bool:
        """Grandezza assoluta (PIL, nati...): tra Paesi si confronta con un indice."""
        return self.change == "percent" and not self.comparable


def load_catalog(path: Path = CATALOG) -> list[Indicator]:
    raw = yaml.safe_load(Path(path).read_text(encoding="utf-8"))
    countries = tuple(raw["countries"])
    catalog, seen = [], set()
    for item in raw["indicators"]:
        try:
            ind = Indicator(**item, countries=countries)
        except TypeError as exc:
            raise ValueError(f"Indicatore {item.get('id', '?')}: {exc}") from exc
        if ind.id in seen:
            raise ValueError(f"Identificativo ripetuto: {ind.id}")
        for name, allowed in _ALLOWED.items():
            if name == "source" and ind.ratio:
                continue
            if getattr(ind, name) not in allowed:
                raise ValueError(f"Indicatore {ind.id}: {name} deve essere uno tra {sorted(allowed)}")
        if ind.good not in ("up", "down", "neutral") and not isinstance(ind.good, (int, float)):
            raise ValueError(f"Indicatore {ind.id}: good deve essere up, down, neutral o un valore obiettivo")
        seen.add(ind.id)
        catalog.append(ind)
    for ind in catalog:
        missing = {*ind.ratio, *filter(None, [ind.parent])} - seen
        if missing or len(ind.ratio) not in (0, 2):
            raise ValueError(f"Indicatore {ind.id}: ratio o parent non validi {sorted(missing)}")
    return catalog
