# Da fare

Situazione al 29 dicembre 2026. Codice, database e funzione sono allineati. Le attività sono caricate e i siti analizzati. Ricerche su DataForSEO, consensi e mail sono ancora a zero.

Questa repo è pubblica: qui non vanno nomi di attività, recapiti o chiavi.

## 1. Far funzionare DataForSEO

Il login salvato è giusto, la password API viene rifiutata.

- [ ] Verificare l'account dalla [dashboard di DataForSEO](https://app.dataforseo.com), [con email o telefono](https://docs.dataforseo.com/v3/appendix/errors/).
- [ ] In [API Access](https://app.dataforseo.com/api-access) premere «Send by e-mail» per ricevere la password API. Non è quella con cui si entra nel sito.
- [ ] Su Supabase, in Edge Functions → Secrets, salvarla come `DATAFORSEO_PASSWORD`: sostituisce quella sbagliata.
- [ ] Nella stessa pagina eliminare le righe inserite per errore, senza toccare le chiavi delle altre app.
- [ ] Nell'app, in Ricerche, premere «Controlla adesso, è gratis»: deve comparire il credito.

## 2. Fare la prima prova

- [ ] In Ricerche scegliere Desenzano, cercare «agenzia immobiliare» e premere i tre pulsanti «Cerca».
- [ ] Aprire la scheda dell'attività scelta e confrontare i controlli con «Dove compare».
- [ ] Decidere se il risultato vale una ricarica.

I voti dicono quanto è preparato il sito. DataForSEO dice in che posizione esce davvero.

| Ricerca | Prezzo |
| --- | --- |
| Google Maps | 0,002 $ |
| Google, con la risposta AI | 0,006 $ |
| ChatGPT | 0,004 $ |
| **Prova completa per una categoria in un comune** | **0,012 $** |
| Ricerche al mese, tutte le categorie di un comune | 0,09 $ |
| Prova completa per le categorie con almeno 5 attività nel comune | circa 3,60 $ |
| Prova completa per tutte le categorie | circa 16 $ |

Prezzi letti il 29 dicembre 2026 sul [listino ufficiale](https://dataforseo.com/pricing). Il credito di prova è 1 $, la ricarica minima 50 $. L'app si ferma al limite scelto nelle Impostazioni, ora 1 $ al mese.

## 3. Preparare report e mail

- [ ] Compilare le Impostazioni, ora vuote: nome, telefono, presentazione, email, mittente e link del pulsante.
- [ ] Creare l'account [Resend](https://resend.com), verificare il dominio e salvare la chiave come `DATAFORSEO_RESEND_KEY`.
- [ ] Facoltativo: salvare la chiave di [Google PageSpeed](https://developers.google.com/speed/docs/insights/v5/get-started) come `DATAFORSEO_PAGESPEED_KEY`. Senza, la velocità non entra nei voti.
- [ ] Aprire dalla scheda il report preparato e rileggerlo prima di mostrarlo a qualcuno.

## 4. Contattare le attività

- [ ] Decidere come chiedere il consenso. Un'email trovata online non basta, [nemmeno per le aziende](https://www.garanteprivacy.it/home/docweb/-/docweb-display/print/2542348).
- [ ] Prima di telefonare per proporre servizi, consultare il [Registro delle opposizioni](https://registrodelleopposizioni.it/operatore/domande-frequenti-operatore/).
- [ ] Registrare nella scheda ogni consenso ricevuto: solo allora l'app può inviare.
- [ ] Mandare la prima mail a un proprio indirizzo, per vedere come arriva.

## 5. Sistemare nel codice

- [ ] In `scripts/categorie.txt` la categoria «servizi immobiliari» contiene molte agenzie. Valutare se unirla ad «agenzia immobiliare», la frase che si usa di solito per cercarle. Le correzioni fatte solo nel database si perdono alla prossima importazione.
- [ ] Per ripetere importazione e analisi: installare [uv](https://docs.astral.sh/uv/) e mettere `SUPABASE_ACCESS_TOKEN` in `.env.local` (vedi [README](README.md#installazione)).

## Quando si cambia computer

Prima di iniziare `git pull`, alla fine `git push`: il progetto si usa da più computer e uno era rimasto indietro di quattro aggiornamenti.

## Messo da parte per ora

- Pubblicare l'app online: oggi si usa solo in locale.
- Rendere privata la repo.
