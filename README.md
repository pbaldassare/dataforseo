# Dataforseo

Mappa le attività di una zona, le divide per settore, analizza i loro siti (SEO, GEO e AEO), prepara un report in PDF per chi ha un sito, per chi ce l'ha guasto e per chi non ce l'ha, e lo manda per email a chi ha dato il consenso. Per WhatsApp prepara il messaggio: lo invia chi usa l'app. Di ogni attività si segnano stato del contatto, note e giorno in cui richiamare.

Zona attuale: Desenzano del Garda, Sirmione, Peschiera del Garda e Lonato del Garda.

Qui c'è solo il codice. Attività, recapiti, consensi e chiavi restano nel database o sul computer di chi lo usa.

## Com'è fatto

| Parte | Che cosa fa |
| --- | --- |
| `scripts/importa.py` | Prende le attività da Overture Maps, le assegna a comune e settore e le carica |
| `scripts/analizza.ts` | Legge i siti, dà i voti e trova email e cellulari |
| `supabase/schema.sql` | Lo spazio `dataforseo` nel database, chiuso all'esterno |
| `supabase/functions/dataforseo` | L'unica porta verso i dati: controlla chi sei, fa le ricerche su DataForSEO e invia la mail |
| `src/` | L'app: panoramica, elenco, mappa, scheda, ricerche e impostazioni |

I voti vanno da 0 a 10. SEO: farsi trovare su Google. GEO: farsi capire e citare dalle AI. AEO: rispondere alle domande dei clienti.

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

4. Crea un [token di accesso Supabase](https://supabase.com/dashboard/account/tokens) con una scadenza breve, limitato a questo progetto e al permesso Database in lettura e scrittura, e mettilo in `.env.local` come `SUPABASE_ACCESS_TOKEN`: lo usano solo i due comandi qui sotto. Poi carica le attività e analizza i siti. Senza `--carica` e `--salva` i due comandi mostrano solo che cosa farebbero:

   ```bash
   npm run importa -- --carica
   npm run analizza -- --salva
   ```

5. Avvia l'app con `npm run dev` e apri <http://127.0.0.1:4430>.

## Chiavi

Queste vanno nei segreti delle funzioni su Supabase (Edge Functions, Secrets), mai in `.env.local`.

| Segreto | Serve per |
| --- | --- |
| `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD` | Ricerche su Google, Google Maps e ChatGPT: [credenziali API](https://app.dataforseo.com/api-access) |
| `DATAFORSEO_RESEND_KEY` | Invio delle mail con [Resend](https://resend.com), da un dominio verificato |

Senza chiavi il resto funziona. Le ricerche a pagamento si fermano al limite mensile scelto nelle impostazioni.

## Regole

- Un'email trovata online non è un consenso. L'app invia il report solo a chi ha un consenso registrato e non revocato, e solo per il canale indicato. «Non ricontattare» ferma ogni invio.
- L'analisi legge la pagina iniziale e, se mancano email o cellulare, quella dei contatti, salvo divieto in `robots.txt`. Si presenta come `AnalisiSitiLocali/1.0`.

## Aggiungere un comune

1. In `scripts/importa.py` aggiungi il nome a `COMUNI`, allarga `RIQUADRO` e cancella `dati/*.parquet`.
2. In `supabase/functions/_shared/analisi.ts` aggiungi il nome a `LUOGHI`.
3. Ripubblica la funzione, poi ripeti importazione e analisi.

## Prove

`npm test` prova la funzione vera su un Postgres temporaneo, senza rete e senza toccare i dati.

## Fonti

Attività e confini: Overture Maps, con [licenze e attribuzioni](https://docs.overturemaps.org/attribution/).
