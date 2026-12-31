// Ricerche locali tramite DataForSEO. Aggiungere "gemini" o "claude" per interrogare solo quel motore.
// npm run posizioni                                               solo il credito, gratis
// npm run posizioni -- "agenzia immobiliare" "Desenzano del Garda"    circa 0,012 dollari
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { abbina, conTesto, type Conosciuta, leggiRisultati, MOTORI, NOMI, parola, PREZZI, richiesta, type Risultato } from "../supabase/functions/_shared/dataforseo.ts";
import { chiedi } from "./chiedi.ts";
import { sql, token } from "./database.ts";

/** Il punto da cui si cerca: la media delle attività di ogni comune, come nell'app. */
const CENTRI: Record<string, { lat: number; lon: number }> = {
  "Desenzano del Garda": { lat: 45.46253, lon: 10.54651 },
  "Lonato del Garda": { lat: 45.45247, lon: 10.49375 },
  "Peschiera del Garda": { lat: 45.43967, lon: 10.6868 },
  Sirmione: { lat: 45.47147, lon: 10.61043 },
};
const SETTIMANA = 7 * 86_400_000;

function esci(messaggio: string): never {
  console.error(messaggio);
  process.exit(1);
}

const [categoria, comune, ...scelti] = process.argv.slice(2);
const motori = MOTORI.filter(m => (scelti.length ? scelti : ["google", "mappa", "chatgpt"]).includes(m));
if (scelti.length && motori.length !== new Set(scelti).size) esci(`Motori ammessi: ${MOTORI.join(", ")}.`);
if (!categoria) {
  const { result } = await chiedi("appendix/user_data").catch((e) => esci(e.message));
  console.log(`Collegato. Credito: ${result?.[0]?.money?.balance ?? "sconosciuto"} dollari.`);
  process.exit();
}
const centro = Object.hasOwn(CENTRI, comune ?? "") ? CENTRI[comune] : esci(`Comune sconosciuto. Scegli tra: ${Object.keys(CENTRI).join(", ")}.`);

mkdirSync("dati/posizioni", { recursive: true });
const cercata = parola(categoria, comune);
if (!token) console.log("Senza SUPABASE_ACCESS_TOKEN i risultati restano solo in dati/posizioni. Rilanciando con il token si salvano, senza ripagarli.");
// Come nell'app: a parità di nome vince l'attività del comune cercato.
const conosciute = (token ? await sql("select id, nome, telefono, cellulare, sito, catena, lat, lon, comune, settore, categoria from dataforseo.attivita order by comune <> :dati #>> '{}'", comune) : []) as Conosciuta[];
await Promise.all(motori.map(async (tipo) => {
  const file = `dati/posizioni/${cercata.toLowerCase().replace(/[^\p{L}\d]+/gu, "-")}-${tipo}.json`;
  // Una ricerca vale una settimana, per non pagarla due volte.
  const fresca = existsSync(file) && Date.now() - statSync(file).mtimeMs < SETTIMANA;
  try {
    if (!fresca) {
      const { costo, result } = await chiedi(...richiesta(tipo, [cercata], centro, comune));
      // La risposta intera è già pagata: si salva prima di leggerla.
      writeFileSync(file, JSON.stringify({ cercata, tipo, giorno: new Date().toISOString(), costo, result }));
    }
    const { costo, giorno, result } = JSON.parse(readFileSync(file, "utf8"));
    const risultati = abbina(leggiRisultati(tipo, result) as Risultato[], conosciute, comune, categoria);
    if (conTesto(tipo) && !risultati.length) throw new Error("Nessuna risposta testuale utilizzabile.");
    const righe = risultati.slice(0, 20).map((x) => `  ${x.evidenza ?? x.posto}. ${x.nome}${x.dominio ? ` (${x.dominio})` : ""}${x.stelle ? ` ${x.stelle} stelle, ${x.recensioni ?? 0} recensioni` : ""}${x.ai ? " [risposta AI]" : ""}`);
    if (token)
      await sql(
        `insert into dataforseo.ricerche (tipo, parola, costo, risultati, creata_il) select n.* from jsonb_to_record(:dati) as n(tipo text, parola text, costo numeric, risultati jsonb, creata_il timestamptz)
         where not exists (select from dataforseo.ricerche r where r.tipo = n.tipo and r.parola = n.parola and r.creata_il = n.creata_il)`,
        { tipo, parola: cercata, costo, risultati, creata_il: giorno },
      );
    console.log([`\n${NOMI[tipo]}: ${fresca ? "già cercato questa settimana, nessuna spesa" : `spesi ${costo} dollari`}`, ...righe].join("\n"));
  } catch (e) {
    process.exitCode = 1;
    console.error(`\n${NOMI[tipo]}: ${(e as Error).message} (costo previsto ${PREZZI[tipo]} dollari)`);
  }
}));
