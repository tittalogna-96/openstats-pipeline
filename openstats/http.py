"""Download con tentativi ripetuti e rispetto dei limiti di ogni fonte."""
from __future__ import annotations

import threading
import time
from pathlib import Path

import requests

# Secondi minimi tra due richieste alla stessa fonte. ISTAT: massimo 5 al minuto.
MIN_INTERVAL = {"istat": 15.0, "eurostat": 0.3, "bancaditalia": 1.0}
TIMEOUT = {"istat": 300, "eurostat": 60, "bancaditalia": 120}


class SourceBlocked(RuntimeError):
    """Fonte che rifiuta l'accesso o non risponde: inutile, o dannoso, insistere."""


class Client:
    _lock = threading.Lock()  # una richiesta alla volta anche con più schede aperte

    def __init__(self, state_dir: Path, sleep=time.sleep, clock=time.time, session=None):
        self.state_dir = Path(state_dir)
        self.state_dir.mkdir(parents=True, exist_ok=True)
        self.sleep, self.clock = sleep, clock
        self.session = session or requests.Session()
        self.session.headers["User-Agent"] = "openstats-pipeline (+https://github.com/tittalogna-96/openstats-pipeline)"

    def _wait_turn(self, source: str) -> None:
        # L'orario è su file: il limite vale anche riavviando subito l'app.
        stamp = self.state_dir / f".last_{source}"
        try:
            last = float(stamp.read_text())
        except (OSError, ValueError):
            last = 0.0
        interval = MIN_INTERVAL[source]
        wait = interval - (self.clock() - last)
        if wait > 0:
            self.sleep(min(wait, interval))
        stamp.write_text(str(self.clock()))

    def get(self, source: str, request: requests.Request, attempts: int = 3) -> bytes:
        with self._lock:
            for attempt in range(1, attempts + 1):
                self._wait_turn(source)
                try:
                    response = self.session.send(self.session.prepare_request(request),
                                                 timeout=TIMEOUT[source])
                except (requests.ConnectionError, requests.Timeout) as exc:
                    if attempt == attempts:
                        raise SourceBlocked(f"fonte non raggiungibile ({type(exc).__name__})") from exc
                else:
                    if response.status_code in (403, 429):
                        raise SourceBlocked(f"accesso rifiutato (HTTP {response.status_code}): "
                                            "riprova più tardi, per ISTAT anche dopo 1-2 giorni")
                    if response.status_code < 500:
                        if response.status_code != 200:
                            raise RuntimeError(f"HTTP {response.status_code}: {response.text[:200]}")
                        return response.content
                    if attempt == attempts:
                        raise RuntimeError(f"errore della fonte (HTTP {response.status_code})")
                self.sleep(2 ** attempt)
        raise AssertionError("irraggiungibile")
