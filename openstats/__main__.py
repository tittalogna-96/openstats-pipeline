"""Uso da terminale: python -m openstats [--force] [--only id ...]"""
import argparse
import sys

from .config import DATABASE, load_catalog
from .pipeline import update
from .storage import Store


def main() -> int:
    parser = argparse.ArgumentParser(prog="openstats", description="Aggiorna le statistiche ufficiali.")
    parser.add_argument("--force", action="store_true", help="riscarica anche i dati delle ultime 12 ore")
    parser.add_argument("--only", nargs="+", metavar="ID", help="aggiorna solo questi indicatori")
    args = parser.parse_args()
    catalog = load_catalog()
    if args.only:
        unknown = set(args.only) - {i.id for i in catalog}
        if unknown:
            parser.error(f"indicatori sconosciuti: {', '.join(sorted(unknown))}")
        catalog = [i for i in catalog if i.id in args.only]

    def progress(share, ind):
        if ind:
            print(f"[{share:4.0%}] {ind.source_name}: {ind.name}", flush=True)

    results = update(catalog, Store(DATABASE), force=args.force, progress=progress)
    errors = [r for r in results if r.status == "errore"]
    done = sum(r.status == "ok" for r in results)
    print(f"\nAggiornati {done}, già recenti {len(results) - done - len(errors)}, errori {len(errors)}")
    for r in errors:
        print(f"  {r.indicator}: {r.message}")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
