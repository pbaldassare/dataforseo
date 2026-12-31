import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { attivita, banco } from "./banco.ts";
import { abbina, leggiRisultati, richiesta, type Risultato } from "../supabase/functions/_shared/dataforseo.ts";

const comune = "Desenzano del Garda", categoria = "dentista", centro = { lat: 45.47, lon: 10.53 };
const fonte = { title: "Informazioni", url: "https://www.studiorossi.it/contatti" };
const gemini = { model: "Gemini", markdown: "Puoi provare **Studio Rossi**.", sources: [fonte],
  items: [{ type: "gemini_text", sources: [fonte, { url: "javascript:void(0)" }] }] };
const claude = { model_name: "claude-haiku-4-5", search_results: [{ url: "https://altro.it" }],
  items: [{ type: "message", sections: [{ type: "text", text: "Controlla gli orari.", annotations: [fonte] }] }] };

test("DataForSEO riceve la domanda, il comune per Claude e la lingua per Gemini", () => {
  const domanda = "Dove trovo un dentista a Desenzano?";
  const [g, gem] = richiesta("gemini", [domanda], centro, comune);
  assert.equal(g, "ai_optimization/gemini/llm_scraper/live/advanced");
  assert.deepEqual(gem, { keyword: domanda, location_code: 2380, language_code: "it" });
  const [c, cl] = richiesta("claude", [domanda], centro, comune);
  assert.equal(c, "ai_optimization/claude/llm_responses/live");
  assert.deepEqual([cl.user_prompt, cl.keyword, cl.web_search, cl.force_web_search, cl.web_search_country_iso_code, cl.web_search_city],
    [domanda, undefined, true, true, "IT", comune]);
});

test("Gemini separa testo e fonti, elimina doppioni e non confonde nomi simili o omonimi", () => {
  const righe = leggiRisultati("gemini", [gemini]) as Risultato[];
  const a = attivita("a"), b = attivita("b", { comune: "Sirmione" });
  assert.deepEqual(abbina(righe, [a, b], comune).map(r => [r.evidenza, r.attivita]),
    [["risposta", undefined], ["nome", "a"], ["fonte", "a"]]);
  assert.equal(abbina(righe, [a, attivita("c")], comune).some(r => r.attivita), false);
  for (const original_text of ["Studio Rossini", "https://studiorossi.it/studio-rossi"]) {
    const testo = leggiRisultati("gemini", [{ items: [{ type: "gemini_text", original_text }] }]) as Risultato[];
    assert.equal(testo[0].nome, original_text);
    assert.equal(abbina(testo, [a]).length, 1);
  }
});

test("Claude ignora le pagine solo consultate e le sezioni che non sono la risposta", () => {
  const righe = leggiRisultati("claude", [claude]) as Risultato[];
  assert.deepEqual(righe.map(r => [r.evidenza, r.dominio]), [["risposta", undefined], ["fonte", "studiorossi.it"]]);
  assert.deepEqual(leggiRisultati("claude", [{ items: [{ type: "reasoning", sections: [{ text: "Studio Rossi" }] }] }]), []);
});

test("il luogo, le attività di altri settori e le parti di nomi non generano menzioni", () => {
  const locali = [
    attivita("a", { nome: "Sorriso" }), attivita("b", { nome: "Sorriso Azzurro" }),
    attivita("c", { nome: "Desenzano" }), attivita("d", { nome: "Bella Vista", settore: "Alloggi", categoria: "hotel" }),
  ];
  const righe = leggiRisultati("gemini", [{ markdown: "Sorriso Azzurro a Desenzano, vicino al Bella Vista." }]) as Risultato[];
  assert.deepEqual(abbina(righe, locali, comune, categoria).map(x => x.attivita), [undefined, "b"]);
});

let b: Awaited<ReturnType<typeof banco>>;
before(async () => {
  b = await banco(54_394);
  Object.assign(b.segreti, { DATAFORSEO_LOGIN: "test", DATAFORSEO_PASSWORD: "test" });
  await b.db.query("insert into dataforseo.attivita select * from jsonb_populate_record(null::dataforseo.attivita, $1)", [JSON.stringify(attivita("a"))]);
});
after(() => b.chiudi());

test("le due analisi passano da DataForSEO, aggiornano la scheda e addebitano una sola volta il costo restituito", async () => {
  const cerca = (tipo: string) => b.chiedi("cerca", { tipo, categoria, comune });
  b.finti["api.dataforseo.com"] = url => ({ tasks: [{ status_code: 20000, cost: 0.00321, result: [url.includes("/gemini/") ? gemini : claude] }] });
  await b.db.exec("update dataforseo.impostazioni set limite_usd = 0.01");
  assert.equal((await cerca("claude")).stato, 409);
  await b.db.exec("update dataforseo.impostazioni set limite_usd = 1");
  for (const tipo of ["claude", "gemini"]) {
    assert.equal((await cerca(tipo)).nuova, true);
    assert.equal(b.chiamate.at(-1)?.corpo[0][tipo === "claude" ? "user_prompt" : "keyword"], "Mi consigli dentista Desenzano del Garda?");
    assert.equal((await cerca(tipo)).nuova, false);
  }
  assert.equal(b.chiamate.filter(x => x.url.startsWith("https://api.dataforseo.com/")).length, 2);
  const dati = await b.chiedi("ricerche");
  assert.equal(dati.speso, 0.00642);
  assert.equal(dati.ultime.length, 2);
  const { visibilita } = await b.chiedi("scheda", { id: "a" });
  assert.deepEqual(visibilita.ricerche.map((x: any) => [x.tipo, x.suoi.map((s: Risultato) => s.evidenza)]),
    [["claude", ["fonte"]], ["gemini", ["nome", "fonte"]]]);
});

test("una risposta vuota non diventa un risultato negativo né viene ripagata subito", async () => {
  await b.db.exec("update dataforseo.ricerche set creata_il = now() - interval '8 days'");
  b.finti["api.dataforseo.com"] = () => ({ tasks: [{ status_code: 20000, cost: 0.004, result: [{ items: [] }] }] });
  const dati = { tipo: "gemini", categoria, comune };
  assert.equal((await b.chiedi("cerca", dati)).stato, 502);
  assert.equal((await b.chiedi("cerca", dati)).stato, 409);
  const { ultime } = await b.chiedi("ricerche");
  assert.equal(ultime.find((x: any) => x.tipo === "gemini").risultati[0].nome, gemini.markdown);
});

test("Gemini in coda usa un solo POST e il ritiro gratuito funziona anche a budget esaurito", async () => {
  const cerca = (modalita?: string) => b.chiedi("cerca", { tipo: "gemini", categoria, comune, modalita });
  const id = "12345678-9999-4444-8111-000000000001";
  await b.db.exec("update dataforseo.ricerche set creata_il = now() - interval '40 days'");
  b.chiamate.length = 0;
  assert.equal((await cerca("ritira")).stato, 409);
  b.finti["api.dataforseo.com"] = () => ({ tasks: [{ id, status_code: 20100, cost: 0.0012, result: null }] });
  assert.deepEqual(await cerca("coda"), { stato: 200, nuova: true, costo: 0.0012, inCoda: true });
  assert.match(b.chiamate.at(-1)!.url, /gemini\/llm_scraper\/task_post$/);
  assert.equal((await cerca()).stato, 409);
  assert.equal((await cerca("coda")).stato, 409);
  const r = await b.chiedi("ricerche");
  assert.equal(r.codaGemini[0].parola, "dentista Desenzano del Garda");
  await b.db.exec("update dataforseo.impostazioni set limite_usd = 0");
  b.finti["api.dataforseo.com"] = () => ({ tasks: [{ id, status_code: 40602, cost: 0, result: null }] });
  assert.equal((await cerca("ritira")).inCoda, true);
  b.finti["api.dataforseo.com"] = () => ({ tasks: [{ id, status_code: 20000, cost: 0, result: [gemini] }] });
  assert.equal((await cerca("ritira")).ritirata, true);
  assert.equal((await cerca("ritira")).stato, 409);
  const dopo = await b.chiedi("ricerche");
  assert.deepEqual(dopo.codaGemini, []);
  assert.equal(dopo.speso, r.speso);
  assert.equal(dopo.ultime.find((x: any) => x.tipo === "gemini").costo, 0.0012);
  const chiamate = b.chiamate.filter(x => x.url.includes("api.dataforseo.com"));
  assert.equal(chiamate.length, 3);
  for (const x of chiamate.slice(1)) {
    assert.ok(x.url.endsWith("/gemini/llm_scraper/task_get/advanced/" + id));
    assert.equal(x.corpo, undefined);
  }
});
