# openstats-pipeline

Lo stato di salute dell'Italia in numeri: scarica le statistiche ufficiali da **ISTAT**, **Banca d'Italia** ed **Eurostat**, e le confronta in una pagina web con gli anni precedenti, con gli altri Paesi europei e tra regioni.

*Configurable ETL pipeline for official statistics via SDMX, published as a static web page. Fetch, store and analyse indicators with SQL, pandas and NumPy.*

## Come funziona

1. Ogni lunedì GitHub Actions scarica i dati dalle fonti e li salva in `site/data.js`.
2. GitHub Pages pubblica la cartella `site/`: una pagina HTML senza server, che si apre anche dal telefono.

La pagina non interroga le fonti a ogni visita, quindi è veloce e rispetta i limiti di ISTAT. Se una fonte non risponde restano visibili i dati precedenti.

## Pubblicazione (una volta sola)

1. In **Settings > Pages**, alla voce **Source**, scegli **GitHub Actions**.
2. In **Actions > pubblica** premi **Run workflow**.

Lo stesso pulsante serve per aggiornare i dati senza aspettare il lunedì.

## Cosa mostra

| Sezione | Contenuto |
|---|---|
| Panoramica | Italia, una regione o una provincia: ultimo valore, variazione annua, situazione |
| Confronto tra anni | Due anni a scelta per qualsiasi territorio: differenza, crescita o diminuzione, miglioramento o peggioramento |
| Obiettivi | Traguardi ufficiali di Italia e UE: quanto manca e se il ritmo degli ultimi 5 e 10 anni basta |
| Regioni e province | Tutte le regioni, tutte le province (anche di una sola regione) o solo i territori scelti, con uno o più indicatori insieme (fino a sei) |
| Spesa pubblica | Le dieci funzioni di spesa, con pensioni, energia, università: in % del PIL, su 100 € di spesa, in euro o per abitante |
| Analisi: Rapporti | Il peso di una voce su un'altra a scelta: pensioni sul PIL, istruzione sulle pensioni, sanità per abitante... |
| Migrazioni | Partenze e rientri, anche per età; sbarchi, irregolari individuati, rimpatri, asilo, permessi, cittadinanze |
| Italia ed Europa | Italia, UE, Germania, Francia e Spagna |
| Dati mensili | Debito pubblico e disoccupazione, mese per mese |
| Analisi: Relazioni | Grafico a punti tra due indicatori, per provincia o regione, con la correlazione dentro ogni area del Paese |
| Analisi: Previsioni | Popolazione, nascite ed età fino al 2100, con e senza migrazioni |
| Criteri | Come nascono i giudizi migliora / peggiora / non valutato, modificabili da chi usa la pagina |
| Fonti | Download in CSV, stato e link di ogni fonte |

In Panoramica e Confronto si sceglie quali indicatori seguire; la scelta resta nel browser. Ogni valore cita la fonte con il link alla tabella ufficiale e all'indirizzo esatto dei dati usati.

Ogni grafico si salva in PNG con l'icona della fotocamera. L'indirizzo cambia con le scelte fatte: copiandolo si condivide esattamente quella vista.

## Fonti

| Fonte | Usata per | Accesso |
|---|---|---|
| [Eurostat](https://ec.europa.eu/eurostat) | Serie nazionali ed europee; popolazione, PIL, istruzione e povertà dei territori | API Statistics (JSON-stat) |
| [ISTAT](https://esploradati.istat.it) | Demografia, lavoro, paghe e Bes dei territori (salute, scuola, sicurezza, ambiente), disoccupazione mensile | Web service SDMX |
| [Ministero dell'Interno](https://www.interno.gov.it) | Migranti sbarcati per anno | Inserito a mano in `indicators.yml` (la fonte è un PDF): **da aggiornare ogni gennaio** |
| [ISTAT, report sulle vittime di omicidio](https://www.istat.it/statistiche-per-temi/focus/violenza-sulle-donne/il-fenomeno/omicidi-di-donne/) | Femminicidi stimati per anno | Inserito a mano in `indicators.yml` (la fonte è un PDF): **da aggiornare quando esce il nuovo report, tra novembre e dicembre** |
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

I campi sono spiegati all'inizio del file. Per Eurostat i filtri devono fissare tutte le dimensioni tranne territorio e anno: se ne manca una, il programma lo segnala. Con `scope: territori` l'indicatore compare per le regioni, e anche per le province se il dataset le contiene.

Con `euro: id` accanto alla percentuale compare lo stesso valore in euro, preso da un altro indicatore del catalogo.

Per un rapporto tra due indicatori basta `ratio: [numeratore, denominatore]` al posto di `source` e `dataset`: lo calcola la pagina e cita entrambe le fonti.

Quando il catalogo cambia in un ramo, GitHub prova da solo il download dalle fonti vere e salva i dati nel ramo.

## Sul proprio PC (facoltativo)

```bash
pip install -r requirements.txt
python -m openstats                      # scarica tutto, circa due minuti
python -m openstats --only debito_pil    # solo alcuni indicatori
python -m openstats --force              # anche i dati scaricati da meno di 12 ore
```

Poi apri `site/index.html` con un doppio clic. I dati restano anche in `data/openstats.db` (SQLite), interrogabile in SQL:

```sql
SELECT a.value AS nati_2015, b.value AS nati_2025
FROM observations a JOIN observations b USING (indicator, geo)
WHERE indicator = 'nascite' AND geo = 'IT' AND a.period = '2015' AND b.period = '2025';
```

## Leggere bene i confronti

- **Obiettivi**: `site/targets.js` contiene traguardo, scadenza e documento ufficiale, citato accanto a ogni obiettivo e nella sezione Fonti. **Va aggiornato a mano** quando cambiano: di sicuro ogni ottobre per deficit e debito (Documento programmatico di finanza pubblica). L'esito prolunga il ritmo medio di 5 e 10 anni: non è una previsione. Il workflow `promemoria traguardi` apre un avviso su GitHub il 20 aprile e il 15 ottobre, con l'elenco e i link da controllare; la pagina mostra la prossima verifica e segnala quelle in ritardo.
- **Ordine degli indicatori**: in tutte le sezioni sono raggruppati per tema e in ordine alfabetico dentro ogni tema. L'ordine dei temi è in `THEMES`, in `site/app.js`.
- **Guida alla lettura**: `site/guide.js` spiega per ogni indicatore che cosa misura, come leggerlo e a cosa fare attenzione. Un nuovo indicatore deve avere la sua voce, altrimenti il test fallisce.
- **Euro correnti o reali**: il menu in alto converte tutti gli importi ai prezzi dell'anno scelto, dal 2000 in poi, con l'indice IPCA. L'anno cambia i valori in euro, non le variazioni in percentuale. Le serie già reali alla fonte, come il PIL a prezzi 2020, restano come sono. Per i territori si usa l'indice nazionale, perché quello locale non è disponibile per tutte le province.
- **Variazione minima**: sotto metà della variazione annua tipica dell'indicatore (mediana) la pagina non dà giudizi. La soglia si cambia in Criteri. È una regola pratica, non un test statistico.
- **Distanza**: per l'Italia è rispetto all'UE, per i territori rispetto all'Italia. Non compare per i totali e per gli indici con base 100.
- **PIL**: per confrontare gli anni usa quello reale; quello nominale include l'inflazione.
- **Cambi di metodo**: se la fonte segnala un'interruzione nella serie, la pagina lo indica. ISTAT non sempre la riporta nei dati scaricati.
- **Revisioni**: le fonti correggono anche gli anni passati, e ogni aggiornamento riscarica la serie completa.
- **Migliora / Peggiora**: dipende dal campo `good` del catalogo, modificabile anche nella sezione Criteri (la modifica resta nel browser), e la pagina mostra sempre il criterio. `up` e `down` indicano la direzione positiva, un numero indica un obiettivo a cui avvicinarsi (l'inflazione al 2%), `neutral` nessun giudizio (popolazione, migrazioni, età media).
- **Spesa per pensioni**: comprende tutte le pensioni al lordo delle imposte (vecchiaia, anticipate, superstiti, invalidità). Le funzioni «vecchiaia» e «superstiti» della spesa pubblica seguono una classificazione diversa e non coincidono.
- **Investimenti in energia**: quelli pubblici diretti sono minimi, perché investono soprattutto le imprese; per questo c'è anche il totale del settore elettricità e gas.
- **Immigrazione irregolare**: nessuna fonte conta tutti gli ingressi. Sbarchi, persone individuate, rimpatri e cittadinanze misurano gruppi e anni diversi e non si sottraggono tra loro.
- **Paga mediana**: ISTAT la pubblica per il settore privato esclusa l'agricoltura; quella Eurostat, per il confronto europeo, esce ogni quattro anni.
- **Province**: istruzione e povertà sono pubblicate solo per regione. I dati ISTAT sul lavoro dei territori partono dal 2018 e nelle province piccole oscillano di più. La Sardegna è divisa nelle cinque province in vigore fino alla riforma più recente.

## Sviluppo

```bash
pip install -r requirements-dev.txt
python -m pytest
node --test tests/analysis.test.js
```

```
indicators.yml           catalogo degli indicatori
openstats/sources/       una fonte per file: richiesta e lettura della risposta
openstats/http.py        limiti di accesso e nuovi tentativi
openstats/pipeline.py    aggiornamento
openstats/storage.py     database SQLite
openstats/export.py      dati per la pagina
site/analysis.js         calcoli e confronti
site/app.js              pagina e grafici (Plotly)
```

Codice con licenza [MIT](LICENSE). I dati restano soggetti alle condizioni delle rispettive fonti.
