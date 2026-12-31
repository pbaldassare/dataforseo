# Da fare

Aggiornamento del 31 dicembre 2026. L'app è online su Cloudflare Pages. Verificati in produzione la lettura del credito DataForSEO e il test mobile di PageSpeed Insights.

Questa repo è pubblica: qui non vanno nomi di attività, recapiti o chiavi.

## 1. Verificare il collegamento DataForSEO

- [x] Salvare il login e la password di [API Access](https://app.dataforseo.com/api-access) nei segreti delle Edge Functions di Supabase.
- [x] In Ricerche premere «Controlla adesso, è gratis» e verificare che compaia il credito.
- [ ] Verificare quali righe erano state inserite per errore nei segreti di Supabase prima di eliminarle. Non toccare le chiavi delle altre app.

Se le credenziali cambiano, aggiornare solo `DATAFORSEO_LOGIN` e `DATAFORSEO_PASSWORD`. Usare i due valori separati. La funzione prepara già l'intestazione di autenticazione in Base64.

## 2. Confrontare la visibilità locale

- [x] Provare Google Maps, Google e ChatGPT per una categoria di Desenzano.
- [x] Aprire la scheda dell'attività scelta e confrontare i controlli con «Dove compare».
- [ ] Decidere se il risultato vale una ricarica.

I voti dicono quanto è preparato il sito. DataForSEO dice in che posizione esce davvero.

| Ricerca | Prezzo |
| --- | --- |
| Google Maps | 0,002 $ |
| Google, con la risposta AI | 0,006 $ |
| ChatGPT | 0,004 $ |
| Google Maps, Google e ChatGPT per una categoria | 0,012 $ |
| Gemini in coda / immediato | 0,0012 $ / 0,004 $ |
| Claude con ricerca web | Variabile, stima di 0,05 $ |
| Ricerche al mese, tutte le categorie di un comune | 0,09 $ |
| Tre motori originari per le categorie con almeno 5 attività nel comune | circa 3,60 $ |
| Tre motori originari per tutte le categorie | circa 16 $ |

[Listino ufficiale](https://dataforseo.com/pricing). L'app verifica il budget prima di ogni ricerca. Il costo di Claude può superare la stima. Vedi [come confrontare gli assistenti AI](README.md#confrontare-gli-assistenti-ai).

## 3. Preparare report e mail

- [ ] Compilare le Impostazioni, ora vuote: nome, telefono, presentazione, email, mittente e link del pulsante.
- [ ] Creare l'account [Resend](https://resend.com), verificare il dominio e salvare la chiave come `DATAFORSEO_RESEND_KEY`.
- [x] Collegare [Google PageSpeed](https://developers.google.com/speed/docs/insights/v5/get-started). La chiave è limitata a PageSpeed Insights API e salvata nei segreti di Supabase come `DATAFORSEO_PAGESPEED_KEY`.
- [x] Leggere un sito dalla scheda di un'attività e verificare che nei controlli compaia il punteggio di velocità da telefono.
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

- Rendere privata la repo.
