"""Un modulo per fonte: request(ind) descrive la richiesta, parse(body, ind) la interpreta.

parse restituisce sempre un DataFrame con colonne geo, period, value, flag.
"""
from . import bancaditalia, eurostat, istat

MODULES = {"eurostat": eurostat, "istat": istat, "bancaditalia": bancaditalia}
