# openstats-pipeline

Lo stato di salute dell'Italia in numeri: scarica le statistiche ufficiali da **ISTAT**, **Banca d'Italia** ed **Eurostat**, le salva in un database locale e le confronta con gli anni precedenti, con gli altri Paesi europei e tra regioni.

*Configurable ETL pipeline for official statistics via SDMX, with a Streamlit dashboard. Fetch, store and analyse indicators with SQL, pandas and NumPy.*

## Avvio

Serve Python 3.11 o successivo.

```bash
git clone https://github.com/tittalogna-96/openstats-pipeline.git
cd openstats-pipeline
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
streamlit run app.py
```

Il browser si apre da solo. Premi **Aggiorna dati**: il primo download richiede circa due minuti.

## Cosa mostra

| Pagina | Contenuto |
|---|---|
| Panoramica | Ultimo valore di ogni indicatore, variazione annua, andamento |
| Confronto tra anni | Due anni a scelta: differenze, media annua, dettaglio con grafici |
| Italia ed Europa | Italia, UE, Germania, Francia e Spagna sulla stessa scala |
| Regioni | Classifica, andamento e variazioni regionali |
| Dati mensili | Debito pubblico e disoccupazione, mese per mese |
| Dati ed esportazione | CSV, Excel e stato di ogni fonte |

Ogni grafico si salva in PNG con l'icona della fotocamera.

## Fonti

| Fonte | Usata per | Accesso |
|---|---|---|
| [Eurostat](https://ec.europa.eu/eurostat) | Serie nazionali ed europee | API Statistics (JSON-stat) |
| [ISTAT](https://esploradati.istat.it) | Dati regionali, disoccupazione mensile | Web service SDMX |
| [Banca d'Italia](https://www.bancaditalia.it/statistiche/basi-dati/bds/) | Debito pubblico mensile | Export della Base Dati Statistica |

Le serie nazionali arrivano da Eurostat, a cui l'ISTAT trasmette i dati italiani, perché così sono calcolate allo stesso modo per tutti i Paesi.

> **Limite ISTAT.** Oltre 5 richieste al minuto ISTAT blocca l'indirizzo IP per 1-2 giorni. Il programma aspetta 15 secondi tra una richiesta e l'altra, anche se viene riavviato, e si ferma al primo rifiuto. Non abbassare `MIN_INTERVAL` in `openstats/http.py`.

## Aggiungere un indicatore

Basta una voce in [`indicators.yml`](indicators.yml), senza toccare il codice:

```yaml
- {id: ricerca, name: Spesa in ricerca e sviluppo, theme: Economia, scope: europa,
   source: eurostat, dataset: rd_e_gerdtot, filters: {sectperf: TOTAL, unit: PC_GDP},
   unit: "% del PIL", decimals: 2, change: points, good: up}
```

I campi sono spiegati all'inizio del file. Per Eurostat i filtri devono fissare tutte le dimensioni tranne Paese e anno: se ne manca una, il programma lo segnala.

## Da terminale

```bash
python -m openstats                      # aggiorna tutto
python -m openstats --only debito_pil    # solo alcuni indicatori
python -m openstats --force              # anche i dati scaricati da meno di 12 ore
```

I dati stanno in `data/openstats.db` (SQLite) e si possono interrogare in SQL:

```sql
SELECT a.value AS nati_2015, b.value AS nati_2025
FROM observations a JOIN observations b USING (indicator, geo)
WHERE indicator = 'nascite' AND geo = 'IT' AND a.period = '2015' AND b.period = '2025';
```

## Leggere bene i confronti

- **PIL**: per confrontare gli anni usa quello reale; quello nominale include l'inflazione.
- **Cambi di metodo**: se la fonte segnala un'interruzione nella serie, l'app lo indica. ISTAT non sempre la riporta nei dati scaricati.
- **Revisioni**: le fonti correggono anche gli anni passati, e ogni aggiornamento riscarica la serie completa.
- **Migliora / Peggiora**: dipende dal campo `good` del catalogo. Gli indicatori senza una direzione condivisa, come popolazione e inflazione, restano neutri.

## Sviluppo

```bash
pip install -r requirements-dev.txt
python -m pytest
```

```
app.py               interfaccia Streamlit
indicators.yml       catalogo degli indicatori
openstats/sources/   una fonte per file: richiesta e lettura della risposta
openstats/http.py    limiti di accesso e nuovi tentativi
openstats/pipeline.py  aggiornamento
openstats/storage.py   database SQLite
openstats/analysis.py  confronti e formati
openstats/charts.py    grafici
```

Codice con licenza [MIT](LICENSE). I dati restano soggetti alle condizioni delle rispettive fonti.
