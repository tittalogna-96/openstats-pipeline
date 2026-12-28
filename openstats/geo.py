"""Territori: nomi italiani e corrispondenza tra i codici delle fonti."""
from __future__ import annotations

import pandas as pd

COUNTRIES = {
    "IT": "Italia", "EU27_2020": "UE-27", "DE": "Germania", "FR": "Francia", "ES": "Spagna",
    "AT": "Austria", "BE": "Belgio", "EL": "Grecia", "NL": "Paesi Bassi", "PL": "Polonia",
    "PT": "Portogallo", "SE": "Svezia",
}
# Trento e Bolzano al posto del totale Trentino-Alto Adige (ITDA), per non contarle due volte.
REGIONS = {
    "ITC1": "Piemonte", "ITC2": "Valle d'Aosta", "ITC3": "Liguria", "ITC4": "Lombardia",
    "ITD1": "P.A. Bolzano", "ITD2": "P.A. Trento", "ITD3": "Veneto",
    "ITD4": "Friuli-Venezia Giulia", "ITD5": "Emilia-Romagna",
    "ITE1": "Toscana", "ITE2": "Umbria", "ITE3": "Marche", "ITE4": "Lazio",
    "ITF1": "Abruzzo", "ITF2": "Molise", "ITF3": "Campania", "ITF4": "Puglia",
    "ITF5": "Basilicata", "ITF6": "Calabria", "ITG1": "Sicilia", "ITG2": "Sardegna",
}

# Codici usati da ISTAT, validi in tutto il progetto.
PROVINCES = {
    "ITC11": "Torino", "ITC12": "Vercelli", "ITC13": "Biella", "ITC14": "Verbano-Cusio-Ossola",
    "ITC15": "Novara", "ITC16": "Cuneo", "ITC17": "Asti", "ITC18": "Alessandria",
    "ITC20": "Aosta", "ITC31": "Imperia", "ITC32": "Savona", "ITC33": "Genova",
    "ITC34": "La Spezia", "ITC41": "Varese", "ITC42": "Como", "ITC43": "Lecco",
    "ITC44": "Sondrio", "ITC45": "Milano", "ITC46": "Bergamo", "ITC47": "Brescia",
    "ITC48": "Pavia", "ITC49": "Lodi", "ITC4A": "Cremona", "ITC4B": "Mantova",
    "IT108": "Monza e della Brianza", "ITD10": "Bolzano", "ITD20": "Trento", "ITD31": "Verona",
    "ITD32": "Vicenza", "ITD33": "Belluno", "ITD34": "Treviso", "ITD35": "Venezia",
    "ITD36": "Padova", "ITD37": "Rovigo", "ITD41": "Pordenone", "ITD42": "Udine",
    "ITD43": "Gorizia", "ITD44": "Trieste", "ITD51": "Piacenza", "ITD52": "Parma",
    "ITD53": "Reggio Emilia", "ITD54": "Modena", "ITD55": "Bologna", "ITD56": "Ferrara",
    "ITD57": "Ravenna", "ITD58": "Forlì-Cesena", "ITD59": "Rimini", "ITE11": "Massa-Carrara",
    "ITE12": "Lucca", "ITE13": "Pistoia", "ITE14": "Firenze", "ITE15": "Prato",
    "ITE16": "Livorno", "ITE17": "Pisa", "ITE18": "Arezzo", "ITE19": "Siena",
    "ITE1A": "Grosseto", "ITE21": "Perugia", "ITE22": "Terni", "ITE31": "Pesaro e Urbino",
    "ITE32": "Ancona", "ITE33": "Macerata", "ITE34": "Ascoli Piceno", "IT109": "Fermo",
    "ITE41": "Viterbo", "ITE42": "Rieti", "ITE43": "Roma", "ITE44": "Latina",
    "ITE45": "Frosinone", "ITF11": "L'Aquila", "ITF12": "Teramo", "ITF13": "Pescara",
    "ITF14": "Chieti", "ITF21": "Isernia", "ITF22": "Campobasso", "ITF31": "Caserta",
    "ITF32": "Benevento", "ITF33": "Napoli", "ITF34": "Avellino", "ITF35": "Salerno",
    "ITF41": "Foggia", "ITF42": "Bari", "ITF43": "Taranto", "ITF44": "Brindisi",
    "ITF45": "Lecce", "IT110": "Barletta-Andria-Trani", "ITF51": "Potenza", "ITF52": "Matera",
    "ITF61": "Cosenza", "ITF62": "Crotone", "ITF63": "Catanzaro", "ITF64": "Vibo Valentia",
    "ITF65": "Reggio Calabria", "ITG11": "Trapani", "ITG12": "Palermo", "ITG13": "Messina",
    "ITG14": "Agrigento", "ITG15": "Caltanissetta", "ITG16": "Enna", "ITG17": "Catania",
    "ITG18": "Ragusa", "ITG19": "Siracusa", "ITG25": "Sassari", "ITG26": "Nuoro",
    "ITG27": "Cagliari", "ITG28": "Oristano", "IT111": "Sud Sardegna",
}
_REGION_OF = {"IT108": "ITC4", "IT109": "ITE3", "IT110": "ITF4", "IT111": "ITG2"}
# Eurostat usa la classificazione NUTS più recente: ITH e ITI al posto di ITD e ITE, più queste eccezioni.
_FROM_NUTS = {
    "ITC4C": "ITC45", "ITC4D": "IT108", "ITF46": "ITF41", "ITF47": "ITF42", "ITF48": "IT110", "ITI35": "IT109",
    "ITG2D": "ITG25", "ITG2E": "ITG26", "ITG2F": "ITG27", "ITG2G": "ITG28", "ITG2H": "IT111",
}
_TO_NUTS = {ours: nuts for nuts, ours in _FROM_NUTS.items()}
# Territori che sono insieme regione (o provincia autonoma) e provincia.
_SAME = {"ITD10": "ITD1", "ITD20": "ITD2", "ITC20": "ITC2"}


def region_of(province: str) -> str:
    return _REGION_OF.get(province, province[:4])


def to_nuts(code: str) -> str:
    return _TO_NUTS.get(code) or code.replace("ITD", "ITH").replace("ITE", "ITI")


FROM_NUTS = {to_nuts(code): code for code in ["IT", *REGIONS, *PROVINCES]}


def italian_only(df, codes: dict | None = None):
    """Tiene Italia, regioni e province, con i codici ISTAT, e completa Aosta, Trento e Bolzano."""
    if codes:
        df = df.assign(geo=df["geo"].map(codes))
    df = df[df["geo"].isin(["IT", *REGIONS, *PROVINCES])]
    present = set(df["geo"])
    copies = [df[df["geo"] == there].assign(geo=missing)
              for province, region in _SAME.items() for there, missing in [(region, province), (province, region)]
              if missing not in present and there in present]
    # Senza altre province il dataset è solo regionale: non c'è nulla da completare.
    return pd.concat([df, *copies], ignore_index=True) if present & set(PROVINCES) else df.reset_index(drop=True)
