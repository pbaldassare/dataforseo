// Quante volte un'attività esce davvero su Google (siti, mappa, risposte pronte, AI) e quante volte ChatGPT la nomina.
// npm run visibilita -- <cartella in dati/report/sorgenti>, che contiene misure.json: { sito, nome, centro, google: [], chatgpt: [] }
// Circa 0,004-0,006 dollari a ricerca. Le risposte intere restano in dati/posizioni e valgono una settimana.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { leggiRisultati, richiesta, type Risultato } from "../supabase/functions/_shared/dataforseo.ts";
import { chiedi } from "./chiedi.ts";

const cartella = `dati/report/sorgenti/${process.argv[2]}`;
const { sito, nome, centro, google, chatgpt } = JSON.parse(readFileSync(`${cartella}/misure.json`, "utf8"));
mkdirSync("dati/posizioni", { recursive: true });
const cita = (x: unknown) => { const s = JSON.stringify(x ?? "").toLowerCase(); return s.includes(sito.toLowerCase()) || s.includes(nome.toLowerCase()); };

async function risposta(tipo: "google" | "chatgpt", testo: string) {
  const file = `dati/posizioni/${testo.toLowerCase().replace(/[^\p{L}\d]+/gu, "-")}-${tipo}.json`;
  if (!existsSync(file) || Date.now() - statSync(file).mtimeMs > 7 * 864e5) {
    const [percorso, corpo] = richiesta(tipo, [testo], centro);
    // Una domanda scritta per intero va fatta così com'è.
    const { costo, result } = await chiedi(percorso, testo.endsWith("?") ? { ...corpo, keyword: testo } : corpo);
    writeFileSync(file, JSON.stringify({ cercata: testo, tipo, giorno: new Date().toISOString(), costo, result }));
  }
  const { costo, giorno, result } = JSON.parse(readFileSync(file, "utf8"));
  return { costo, giorno, result, items: (result?.[0]?.items ?? []) as any[] };
}

const lavori = [...google.map((t: string) => ["google", t]), ...chatgpt.map((t: string) => ["chatgpt", t])] as ["google" | "chatgpt", string][];
const esiti: Record<string, unknown>[] = Array(lavori.length);
let prossimo = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (prossimo < lavori.length) {
    const i = prossimo++, [tipo, testo] = lavori[i];
    try {
      const { costo, giorno, result, items } = await risposta(tipo, testo);
      const risultati = leggiRisultati(tipo, result) as Risultato[];
      const di = (t: string) => items.filter((x) => x.type === t);
      esiti[i] = tipo === "chatgpt"
        ? { tipo, testo, giorno, costo, // Nominata nella risposta è diverso da «sito letto mentre cercava».
          nominata: cita(items), sito_letto: cita(result), consigliate: risultati.slice(0, 8).map((r) => r.nome) }
        : {
            tipo, testo, giorno, costo,
            posto_sito: risultati.find((r) => !r.ai && r.dominio === sito)?.posto ?? null,
            siti: risultati.filter((r) => !r.ai).map((r) => r.dominio ?? r.nome),
            annuncio: di("paid").some(cita),
            posto_mappa: di("local_pack").find(cita)?.rank_group ?? null,
            mappa: di("local_pack").map((x) => x.title),
            in_evidenza: di("featured_snippet").map((x) => ({ titolo: x.title, sua: cita(x) })),
            domande_correlate: di("people_also_ask").flatMap((x) => x.items ?? []).map((x: any) => ({ domanda: x.title, sua: cita(x) })),
            risposta_ai: di("ai_overview").length ? { sua: di("ai_overview").some(cita) } : null,
          };
    } catch (e) {
      process.exitCode = 1;
      esiti[i] = { tipo, testo, errore: (e as Error).message };
    }
  }
}));
writeFileSync(`${cartella}/visibilita.json`, JSON.stringify(esiti, null, 2));
for (const e of esiti) console.log(JSON.stringify(e));
