// Salva nel database l'analisi e il PDF di un'attività: npm run salva -- <cartella in dati/report/sorgenti> "<file PDF>"
// La cartella contiene dati.json: { attivita, giorno, voti: { seo, geo, aeo, controlli }, ... }. Rifarlo aggiorna, non raddoppia.
import { readFileSync } from "node:fs";
import { sql } from "./database.ts";

const [cartella, file] = process.argv.slice(2);
if (!cartella || !file) throw new Error('Uso: npm run salva -- <cartella> "<file PDF>"');
const { attivita, giorno, voti, ...dati } = JSON.parse(readFileSync(`dati/report/sorgenti/${cartella}/dati.json`, "utf8"));
const pdf = readFileSync(file);
if (pdf.subarray(0, 5).toString() !== "%PDF-") throw new Error(`${file} non è un PDF.`);

const [salvato] = await sql(
  `with n as (select * from jsonb_to_record(:dati) as n(attivita text, giorno date, seo smallint, geo smallint, aeo smallint, controlli jsonb, dati jsonb, pdf text)),
  v as (insert into dataforseo.analisi (attivita_id, giorno, seo, geo, aeo, controlli) select attivita, giorno, seo, geo, aeo, controlli from n
    on conflict (attivita_id, giorno) do update set seo = excluded.seo, geo = excluded.geo, aeo = excluded.aeo, controlli = excluded.controlli)
  insert into dataforseo.report (attivita_id, giorno, dati, pdf) select attivita, giorno, dati, decode(pdf, 'base64') from n
    on conflict (attivita_id, giorno) do update set dati = excluded.dati, pdf = excluded.pdf
  returning giorno, length(pdf) as byte`,
  { attivita, giorno, ...voti, dati, pdf: pdf.toString("base64") },
);
if (Number(salvato?.byte) !== pdf.length) throw new Error("Il PDF nel database non corrisponde al file.");
console.log(`Salvati voti, dati e PDF (${Math.round(pdf.length / 1024)} KB) del ${salvato.giorno}.`);
