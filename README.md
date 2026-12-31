# Dataforseo

Mappa le attività di una zona, le divide per settore, analizza i loro siti (SEO, GEO e AEO), crea un report in PDF per chi non ha un sito o ce l'ha guasto, conserva quelli preparati a mano per i siti analizzati e li manda per email a chi ha dato il consenso. Per WhatsApp prepara il messaggio: lo invia chi usa l'app. Di ogni attività si segnano stato del contatto, note e giorno in cui richiamare.

Zona attuale: Desenzano del Garda, Sirmione, Peschiera del Garda e Lonato del Garda.

Qui c'è solo il codice. Attività, recapiti, consensi e chiavi restano nel database o sul computer di chi lo usa.

Che cosa manca: [DA-FARE.md](DA-FARE.md).

## Com'è fatto

| Parte | Che cosa fa |
| --- | --- |
| `scripts/importa.py` | Prende le attività da Overture Maps, le assegna a comune e settore e le carica |
| `scripts/analizza.ts` | Legge i siti, dà i voti e trova email e cellulari |
| `scripts/report.py` | Impagina i report dei siti analizzati con voti, grafici e confronto locale |
| `supabase/schema.sql` | Lo spazio `dataforseo` nel database, chiuso all'esterno |
| `supabase/functions/dataforseo` | L'unica porta verso i dati: controlla chi sei, fa le ricerche su DataForSEO e invia la mail |
| `src/` | L'app: panoramica, elenco, mappa, scheda, ricerche e impostazioni |

I voti da 0 a 10 servono a ordinare l'elenco e compaiono nel PDF preparato per i siti analizzati. La SEO riguarda la ricerca su Google, la GEO la leggibilità per le AI e la AEO le risposte alle domande dei clienti. I report automatici per attività senza sito o con sito guasto restano senza voti.

### Da dove vengono i voti

I controlli e i pesi stanno in `supabase/functions/_shared/controlli.ts`. I pesi sono una scelta nostra, fatta seguendo le fonti ufficiali: Google non pubblica numeri. Dicono quanto è preparato il sito, non in che posizione esce.

| Scelta | Perché |
| --- | --- |
| Pagina nascosta a Google: SEO e GEO al massimo 2 | Per comparire, anche nelle risposte AI, la pagina [deve essere indicizzata](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) |
| Manca un controllo essenziale: al massimo 7 | Un sito che non nomina la città non può risultare «Buono» |
| Dati strutturati: peso 1 | Per le funzioni AI di Google [non servono](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), restano utili per i risultati arricchiti |
| Domande frequenti: peso 1 | Google [non mostra più](https://developers.google.com/search/updates) i risultati arricchiti per le FAQ: servono ai clienti, non alla posizione |
| Mappa del sito: fuori dal voto | Per Google [non è obbligatoria](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) |
| Descrizione e titolo principale: peso 1 | Google usa [di solito il testo della pagina](https://developers.google.com/search/docs/fundamentals/seo-starter-guide), e i titoli non hanno un ordine o un numero ideale |
| Velocità: peso 2 | Google [ne tiene conto](https://developers.google.com/search/docs/appearance/page-experience), ma da sola non basta. È una prova simulata, sufficiente da 50 su 100 |
| Per ChatGPT conta `OAI-SearchBot` | È il programma che [decide la presenza](https://developers.openai.com/api/docs/bots) nelle sue ricerche |

Su Google Maps contano [pertinenza, distanza e notorietà](https://support.google.com/business/answer/7091), recensioni comprese: qui non entrano nel voto.

## Installazione

Servono Node 24 o successivo, [uv](https://docs.astral.sh/uv/) e la [CLI di Supabase](https://supabase.com/docs/guides/cli) con l'accesso già fatto.

1. Installa e indica il progetto Supabase in `.env.local`:

   ```bash
   npm install
   cp .env.example .env.local
   ```

2. Nell'editor SQL di Supabase esegui `supabase/schema.sql`, poi abilita il tuo account:

   ```sql
   insert into dataforseo.amministratori select id from auth.users where email = 'nome@esempio.it';
   ```

3. Pubblica la funzione. `--no-verify-jwt` serve perché l'accesso lo controlla la funzione stessa:

   ```bash
   supabase functions deploy dataforseo --project-ref IL-TUO-PROGETTO --no-verify-jwt --use-api
   ```

4. Crea un [token di accesso Supabase](https://supabase.com/dashboard/account/tokens) con una scadenza breve, limitato a questo progetto e al permesso Database in lettura e scrittura, e mettilo in `.env.local` come `SUPABASE_ACCESS_TOKEN`: lo usano solo i comandi da questo PC. Poi carica le attività e analizza i siti. Senza `--carica` e `--salva` i due comandi mostrano solo che cosa farebbero:

   ```bash
   npm run importa -- --carica
   npm run analizza -- --salva
   ```

   Dal PC si possono anche misurare le posizioni con le credenziali DataForSEO in `.env.local` e salvare nel database dati e PDF di un report.

   ```bash
   npm run posizioni -- "agenzia immobiliare" "Desenzano del Garda"
   npm run posizioni -- "agenzia immobiliare" "Desenzano del Garda" gemini claude
   npm run visibilita -- nome-attivita   # le ricerche scritte in dati/report/sorgenti/nome-attivita/misure.json
   npm run tecnica -- sito.it nome-attivita   # legge le pagine della mappa del sito
   uv run scripts/report.py nome-attivita
   npm run salva -- nome-attivita "dati/report/output/pdf/nome-attivita-AAAA-MM-GG.pdf"
   ```

5. Avvia l'app con `npm run dev` e apri <http://127.0.0.1:4430>.

## Link social di Overture Maps

L'importatore usa il campo [socials](https://docs.overturemaps.org/schema/reference/places/place/) e recupera anche i link social riconoscibili in `websites`. Per ogni attività salva in `attivita.social_overture` la versione disponibile e i link con campo e ID di origine, anche dalle schede accorpate. Un elenco vuoto indica che non sono stati trovati link. Il valore SQL `NULL` indica che la scheda non è stata controllata. I link possono riferirsi anche a contenuti o a una catena e vanno verificati.

Su un database già installato senza il campo, eseguire una volta `alter table dataforseo.attivita add column if not exists social_overture jsonb`. Il comando `npm run importa -- --solo-social` aggiorna solo questo campo per ID e comune delle attività esistenti, usando i file locali come l'importazione completa. Per leggere un nuovo rilascio, archiviare prima `dati/places.parquet`, `dati/places.release` e `dati/areas.parquet`. Nessun profilo costituisce consenso al contatto.

## Report del sito e pagina social facoltativa

Il comando `uv run scripts/report.py nome-attivita` legge tre file locali nella cartella `dati/report/sorgenti/nome-attivita/`. Non interroga le API e non cambia i dati in Supabase. Un esempio con dati fittizi è in [test/test_report.py](test/test_report.py).

- `dati.json` contiene gli stessi dati di `scripts/salva.ts`, inclusi ID attività, giorno e voti dell'analisi.
- Se `dati.json` contiene anche `social`, il PDF aggiunge una terza pagina con il confronto dei follower Facebook, i link ai profili e tre azioni per il mese successivo. Usare solo pagine con conteggi disponibili, indicare la data e distinguere i profili confermati da quelli da verificare. Senza questa sezione il PDF mantiene due pagine.
- `mappa.json` contiene parola, giorno, totale e risultati della ricerca Maps salvata. Occorrono i primi dieci risultati e la scheda abbinata all'attività. Le mediane di stelle e recensioni escludono separatamente i dati assenti.
- `grafica.json` contiene testi, fonti, cinque conteggi tecnici, tre priorità e fino a cinque righe di visibilità a cura di chi prepara il report. Un esito nullo viene stampato come «Non misurato».

Verificare il PDF prima di usare `npm run salva`, che aggiorna analisi, dati e PDF per la stessa attività e lo stesso giorno. La cartella `dati/` resta fuori da Git.

## Chiavi

Queste vanno nei segreti delle funzioni su Supabase (Edge Functions, Secrets), mai in `.env.local`.

| Segreto | Serve per |
| --- | --- |
| `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD` | [Credenziali API](https://app.dataforseo.com/api-access) per Google, Google Maps, ChatGPT, Gemini, Claude e volumi |
| `DATAFORSEO_PAGESPEED_KEY` | Velocità dei siti con [Google PageSpeed](https://developers.google.com/speed/docs/insights/v5/get-started), quando si rilegge un sito dalla scheda |
| `DATAFORSEO_RESEND_KEY` | Invio delle mail con [Resend](https://resend.com), da un dominio verificato |

Senza chiavi il resto funziona.

## Confrontare gli assistenti AI

Dalla scheda di un'attività selezionare **Confronta ChatGPT, Gemini e Claude**. In Ricerche scegliere il motore e poi aprire il nome della ricerca per leggere i risultati. La stessa ricerca per motore, categoria e comune si riusa per sette giorni.

- [Gemini](https://docs.dataforseo.com/v3/ai_optimization/gemini/llm_scraper/live/advanced/) usa LLM Scraper in italiano per l'Italia, con il comune nella domanda. [Prezzi](https://dataforseo.com/pricing/ai-optimization/llm-scraper) di 0,004 USD per la ricerca immediata e 0,0012 USD in coda standard. Per evitare il timeout di 120 secondi, nell'app scegliere **In coda** e poi **Controlla gratis** sulla stessa riga. Il risultato si può [ritirare entro 30 giorni](https://docs.dataforseo.com/v3/ai_optimization/gemini/llm_scraper/task_get/advanced/). I comandi da PC usano la modalità immediata.
- [Claude](https://docs.dataforseo.com/v3/ai_optimization/claude/llm_responses/live/) usa Haiku 4.5 con ricerca web e città impostata. È una risposta del modello via API. [Prezzo live](https://dataforseo.com/pricing/ai-optimization/llm-responses) di 0,0006 USD più modello e ricerca web. L'app chiede conferma e riserva 0,05 USD come stima. Il costo finale può superare la stima e il budget residuo.
- Per entrambi si conservano separatamente testo, nomi individuati nel comune e fonti citate. I nomi brevi o ambigui possono sfuggire. Verificare sempre la risposta. Una menzione non rappresenta una posizione in classifica.

L'app controlla il limite mensile prima della richiesta e registra il costo comunicato da DataForSEO. I comandi da PC usano una cache locale separata e non applicano il limite dell'app. Il primo esempio di `posizioni` usa i tre motori originari (circa 0,012 USD). Il secondo usa solo Gemini e Claude. Con `visibilita` si possono aggiungere a `misure.json` i campi `comune`, `gemini` e `claude`, questi ultimi due come elenchi di domande. I campi assenti non generano richieste.

Su un database già esistente con i soli quattro tipi originari, estendere il vincolo prima di distribuire la funzione. Per le installazioni nuove è già incluso in `supabase/schema.sql`.

```sql
alter table dataforseo.ricerche
  add column if not exists gemini_task uuid check (gemini_task is null or tipo = 'gemini'),
  drop constraint ricerche_tipo_check,
  add constraint ricerche_tipo_check check (tipo in ('mappa', 'google', 'chatgpt', 'gemini', 'claude', 'volumi'));
```

## Regole

- Un'email trovata online non è un consenso. L'app invia il report solo a chi ha un consenso registrato e non revocato, e solo per il canale indicato. «Non ricontattare» ferma ogni invio.
- Per un sito analizzato parte solo il report preparato e salvato con `npm run salva`, il più recente. Se manca, l'app non invia.
- L'analisi legge la pagina iniziale e, se mancano email o cellulare, quella dei contatti, salvo divieto in `robots.txt`. Si presenta come `AnalisiSitiLocali/1.0`.

## Aggiungere un comune

1. In `scripts/importa.py` aggiungi il nome a `COMUNI`, allarga `RIQUADRO` e cancella `dati/*.parquet`.
2. In `supabase/functions/_shared/analisi.ts` aggiungi il nome a `LUOGHI`.
3. Ripubblica la funzione, poi ripeti importazione e analisi.

## Prove

`npm test` prova la funzione vera su un Postgres temporaneo, senza rete e senza toccare i dati.

## Fonti

Attività e confini: Overture Maps, con [licenze e attribuzioni](https://docs.overturemaps.org/attribution/).
