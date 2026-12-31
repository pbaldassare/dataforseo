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
| `supabase/schema.sql` | Lo spazio `dataforseo` nel database, chiuso all'esterno |
| `supabase/functions/dataforseo` | L'unica porta verso i dati: controlla chi sei, fa le ricerche su DataForSEO e invia la mail |
| `src/` | L'app: panoramica, elenco, mappa, scheda, ricerche e impostazioni |

I voti servono solo a ordinare l'elenco: non compaiono nella scheda, nei report automatici, nelle mail o su WhatsApp. Vanno da 0 a 10. SEO: farsi trovare su Google. GEO: farsi capire e citare dalle AI. AEO: rispondere alle domande dei clienti.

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

   Dal PC si possono anche misurare le posizioni con DataForSEO (con le sue due chiavi in `.env.local`, circa 0,012 dollari) e salvare nel database dati e PDF di un report:

   ```bash
   npm run posizioni -- "agenzia immobiliare" "Desenzano del Garda"
   npm run visibilita -- nome-attivita   # le ricerche scritte in dati/report/sorgenti/nome-attivita/misure.json
   npm run tecnica -- sito.it nome-attivita   # legge le pagine della mappa del sito
   npm run salva -- nome-attivita "dati/report/Nome attività.pdf"
   ```

5. Avvia l'app con `npm run dev` e apri <http://127.0.0.1:4430>.

## Chiavi

Queste vanno nei segreti delle funzioni su Supabase (Edge Functions, Secrets), mai in `.env.local`.

| Segreto | Serve per |
| --- | --- |
| `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD` | Ricerche su Google, Google Maps e ChatGPT: [credenziali API](https://app.dataforseo.com/api-access) |
| `DATAFORSEO_PAGESPEED_KEY` | Velocità dei siti con [Google PageSpeed](https://developers.google.com/speed/docs/insights/v5/get-started), quando si rilegge un sito dalla scheda |
| `DATAFORSEO_RESEND_KEY` | Invio delle mail con [Resend](https://resend.com), da un dominio verificato |

Senza chiavi il resto funziona. Le ricerche a pagamento si fermano al limite mensile scelto nelle impostazioni.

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
