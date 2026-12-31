// misure.json contiene sito, nome, centro, comune e gli elenchi facoltativi google, chatgpt, gemini, claude.
// Claude ha un costo variabile. Le risposte in dati/posizioni valgono una settimana.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { abbina, conTesto, leggiRisultati, richiesta, type Risultato } from "../supabase/functions/_shared/dataforseo.ts";
import { chiedi } from "./chiedi.ts";

const cartella = `dati/report/sorgenti/${process.argv[2]}`;
const misure = JSON.parse(readFileSync(`${cartella}/misure.json`, "utf8"));
const { sito, nome, centro, comune } = misure;
const motori = ["google", "chatgpt", "gemini", "claude"] as const;
type Canale = typeof motori[number];
mkdirSync("dati/posizioni", { recursive: true });
const cita = (x: unknown) => { const s = JSON.stringify(x ?? "").toLowerCase(); return s.includes(sito.toLowerCase()) || s.includes(nome.toLowerCase()); };

async function risposta(tipo: Canale, testo: string) {
  const file = `dati/posizioni/${testo.toLowerCase().replace(/[^\p{L}\d]+/gu, "-")}-${tipo}.json`;
  if (!existsSync(file) || Date.now() - statSync(file).mtimeMs > 7 * 864e5) {
    const { costo, result } = await chiedi(...richiesta(tipo, [testo], centro, comune));
    writeFileSync(file, JSON.stringify({ cercata: testo, tipo, giorno: new Date().toISOString(), costo, result }));
  }
  const { costo, giorno, result } = JSON.parse(readFileSync(file, "utf8"));
  return { costo, giorno, result, items: (result?.[0]?.items ?? []) as any[] };
}

const lavori = motori.flatMap(tipo => (misure[tipo] ?? []).map((t: string) => [tipo, t])) as [Canale, string][];
const esiti: Record<string, unknown>[] = Array(lavori.length);
let prossimo = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (prossimo < lavori.length) {
    const i = prossimo++, [tipo, testo] = lavori[i];
    try {
      const { costo, giorno, result, items } = await risposta(tipo, testo);
      const risultati = leggiRisultati(tipo, result) as Risultato[];
      if (conTesto(tipo)) {
        if (!risultati.length) throw new Error("Nessuna risposta testuale utilizzabile.");
        const righe = abbina(risultati, [{ id: "sito", nome, sito, comune, catena: false, telefono: null, cellulare: null, ...centro }], comune);
        const fonti = righe.filter(r => r.evidenza === "fonte");
        esiti[i] = { tipo, testo, giorno, costo, risposta: righe[0].nome, modello: righe[0].modello,
          nominata: righe.some(r => r.evidenza === "nome"), sito_citato: fonti.some(r => r.attivita), fonti: fonti.map(r => r.url) };
        continue;
      }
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
