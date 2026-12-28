"""Nomi italiani dei territori."""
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


def geo_name(code: str) -> str:
    return COUNTRIES.get(code) or REGIONS.get(code) or code
