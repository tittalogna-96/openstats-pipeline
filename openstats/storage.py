"""Archivio locale SQLite."""
from __future__ import annotations

import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

SCHEMA = """
CREATE TABLE IF NOT EXISTS observations (
    indicator TEXT NOT NULL,
    geo       TEXT NOT NULL,
    period    TEXT NOT NULL,          -- 2025 oppure 2025-10
    value     REAL NOT NULL,
    flag      TEXT NOT NULL DEFAULT '',-- b = interruzione, p = provvisorio, e = stima
    PRIMARY KEY (indicator, geo, period)
);
CREATE TABLE IF NOT EXISTS downloads (
    indicator  TEXT PRIMARY KEY,
    fetched_at TEXT,                  -- ultimo download riuscito (UTC)
    url        TEXT,
    error      TEXT NOT NULL DEFAULT ''-- vuoto se l'ultimo tentativo è riuscito
);
"""


class Store:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self._connect()) as con, con:
            con.executescript(SCHEMA)

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path, timeout=30)

    def replace(self, indicator: str, df: pd.DataFrame, url: str) -> None:
        """Sostituisce la serie in un'unica transazione: le revisioni delle fonti entrano tutte insieme."""
        rows = [(indicator, *r) for r in df[["geo", "period", "value", "flag"]].itertuples(index=False)]
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        with closing(self._connect()) as con, con:
            con.execute("DELETE FROM observations WHERE indicator = ?", (indicator,))
            con.executemany("INSERT INTO observations VALUES (?, ?, ?, ?, ?)", rows)
            con.execute("INSERT OR REPLACE INTO downloads VALUES (?, ?, ?, '')", (indicator, now, url))

    def record_error(self, indicator: str, url: str, error: str) -> None:
        """Annota l'errore senza toccare i dati già scaricati."""
        with closing(self._connect()) as con, con:
            con.execute("""INSERT INTO downloads VALUES (?, NULL, ?, ?)
                           ON CONFLICT(indicator) DO UPDATE SET error = excluded.error""",
                        (indicator, url, error))

    def observations(self) -> pd.DataFrame:
        with closing(self._connect()) as con:
            return pd.read_sql_query("SELECT * FROM observations ORDER BY indicator, geo, period", con)

    def downloads(self) -> pd.DataFrame:
        with closing(self._connect()) as con:
            return pd.read_sql_query("SELECT * FROM downloads", con).set_index("indicator")
