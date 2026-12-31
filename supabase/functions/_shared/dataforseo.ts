export const MOTORI = ["mappa", "google", "chatgpt", "gemini", "claude"] as const;
export type Motore = typeof MOTORI[number];
export type Tipo = Motore | "volumi";
export const conTesto = (tipo: Tipo): tipo is "gemini" | "claude" => tipo === "gemini" || tipo === "claude";
export const MODELLO_CLAUDE = "claude-haiku-4-5";
export const GEMINI_CODA = 0.0012;

/** Costo previsto in dollari (listino di dicembre 2026). Quello vero arriva con la risposta. */
// Per Claude si accantona una stima. Il costo finale dipende da token e ricerche web.
export const PREZZI: Record<Tipo, number> = { mappa: 0.002, google: 0.006, chatgpt: 0.004, gemini: 0.004, claude: 0.05, volumi: 0.09 };
export const NOMI: Record<Tipo, string> = { mappa: "Google Maps", google: "Google", chatgpt: "ChatGPT", gemini: "Gemini", claude: "Claude", volumi: "Ricerche al mese" };

export const parola = (categoria: string, comune: string) => `${categoria} ${comune}`;

export interface Risultato {
  evidenza?: "risposta" | "nome" | "fonte";
  url?: string;
  modello?: string;
  posto: number;
  nome: string;
  dominio?: string;
  telefono?: string;
  stelle?: number;
  recensioni?: number;
  /** Citato nella risposta AI di Google, non nei risultati normali. */
  ai?: true;
  lat?: number;
  lon?: number;
  /** id della nostra attività, se riconosciuta. */
  attivita?: string;
}
export interface Volume {
  parola: string;
  volume: number | null;
}

/** Percorso e corpo della richiesta. Google e la mappa rispondono come a chi si trova in quel punto, il centro del comune. */
export function richiesta(tipo: Tipo, parole: string[], centro: { lat: number; lon: number }, comune?: string): [string, Record<string, unknown>] {
  const [keyword] = parole, domanda = keyword.trimEnd().endsWith("?") ? keyword : `Mi consigli ${keyword}?`;
  const punto = () => `${centro.lat.toFixed(5)},${centro.lon.toFixed(5)}`;
  switch (tipo) {
    // search_places spento: altrimenti le ricerche locali possono finire in un'altra zona (documentazione DataForSEO).
    case "mappa":
      return ["serp/google/maps/live/advanced", { keyword, location_coordinate: `${punto()},13z`, language_code: "it", depth: 100, search_places: false }];
    case "google":
      return ["serp/google/organic/live/advanced", { keyword, location_coordinate: `${punto()},200`, language_code: "it", depth: 10, load_async_ai_overview: true }];
    case "chatgpt":
      return ["ai_optimization/chat_gpt/llm_scraper/live/advanced", { keyword: domanda, location_code: 2380, language_code: "it", force_web_search: true }];
    case "gemini":
      return ["ai_optimization/gemini/llm_scraper/live/advanced", { keyword: domanda, location_code: 2380, language_code: "it" }];
    case "claude":
      return ["ai_optimization/claude/llm_responses/live", {
        model_name: MODELLO_CLAUDE, user_prompt: domanda, max_output_tokens: 800,
        web_search: true, force_web_search: true, web_search_country_iso_code: "IT",
        ...(comune && { web_search_city: comune }),
        system_message: "Rispondi in italiano. Indica i nomi delle attività consigliate e cita le fonti che hai verificato.",
      }];
    case "volumi":
      return ["keywords_data/google_ads/search_volume/live", { keywords: parole.filter((p) => p.length <= 80 && p.split(" ").length <= 10).slice(0, 1000), location_code: 2380, language_code: "it" }];
  }
}

const host = (d?: string | null) => d?.toLowerCase().replace(/^www\./, "") || undefined;

// deno-lint-ignore no-explicit-any
type Json = any;

/** Google passa i collegamenti da google.com/goto: il sito vero si legge nel percorso mostrato sotto il titolo. */
const sitoDi = (x: Json) => {
  const d = host(x.domain);
  return d === "google.com" ? host(x.breadcrumb?.match(/^https?:\/\/([^\s/›]+)/)?.[1]) : d;
};

export function leggiRisultati(tipo: Tipo, result: Json[] | null): Risultato[] | Volume[] {
  if (tipo === "volumi") return (result ?? []).map((x) => ({ parola: x.keyword, volume: x.search_volume ?? null }));
  const r = result?.[0] ?? {}, items: Json[] = r.items ?? [];
  if (conTesto(tipo)) return leggiRisposta(tipo, r);
  const scheda = (x: Json, posto: number): Risultato => ({
    posto,
    nome: x.title ?? x.source ?? x.domain ?? "",
    dominio: sitoDi(x),
    telefono: x.phone ?? undefined,
    stelle: x.rating?.value ?? undefined,
    recensioni: x.rating?.votes_count ?? x.reviews_count ?? undefined,
    lat: x.latitude ?? undefined,
    lon: x.longitude ?? undefined,
  });
  if (tipo === "mappa") return items.filter((x) => x.type === "maps_search").map((x) => scheda(x, x.rank_group));
  if (tipo === "google")
    return [
      ...items.filter((x) => x.type === "organic").map((x) => scheda(x, x.rank_group)),
      ...items.filter((x) => x.type === "ai_overview").flatMap((x) => x.references ?? []).map((x: Json, i: number) => ({ ...scheda(x, i + 1), ai: true as const })),
    ];
  const consigliate = items.filter((x) => x.type === "chat_gpt_local_businesses").flatMap((x) => x.items ?? []);
  const gia = new Set(consigliate.map((x: Json) => host(x.domain)));
  return [...consigliate, ...(r.sources ?? []).filter((x: Json) => !gia.has(host(x.domain)))].map((x, i) => scheda(x, i + 1));
}

// Le pagine soltanto consultate da Claude (search_results) non sono citazioni.
function leggiRisposta(tipo: "gemini" | "claude", r: Json): Risultato[] {
  const items: Json[] = Array.isArray(r.items) ? r.items : [];
  const sezioni = items.filter(x => x?.type === "message").flatMap(x => x.sections ?? []).filter(x => x?.type === "text");
  const gemini = items.filter(x => x?.type === "gemini_text" || x?.type === "gemini_table");
  const testo = tipo === "claude"
    ? sezioni.map(x => x.text).filter(Boolean).join("\n")
    : r.markdown?.trim() || gemini.map(x => x.original_text || x.markdown).filter(Boolean).join("\n");
  if (!testo?.trim()) return [];
  const fonti: Json[] = tipo === "claude"
    ? sezioni.flatMap(x => x.annotations ?? [])
    : [...(r.sources ?? []), ...gemini.flatMap(x => x.sources ?? [])];
  const righe: Risultato[] = [{ posto: 0, evidenza: "risposta", nome: testo.trim(), modello: r.model_name ?? r.model }];
  const viste = new Set<string>();
  for (const f of fonti) {
    const indirizzo = f?.url || (f?.domain && "https://" + f.domain);
    if (!indirizzo || !URL.canParse(indirizzo)) continue;
    const url = new URL(indirizzo);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) continue;
    url.hash = "";
    if (viste.has(url.href)) continue;
    viste.add(url.href);
    const dominio = host(url.hostname);
    righe.push({ evidenza: "fonte", posto: viste.size, nome: f.title || dominio || url.href, dominio, url: url.href });
  }
  return righe;
}

export interface Conosciuta {
  comune?: string;
  categoria?: string | null;
  settore?: string;
  id: string;
  nome: string;
  telefono: string | null;
  cellulare: string | null;
  sito: string | null;
  catena: boolean;
  lat: number;
  lon: number;
}

const cifre = (t?: string | null) => (t ?? "").replace(/^\s*(\+|00)39/, "").replace(/\D/g, "");
const lettere = (t: string) => t.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const metri = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot((a.lat - b.lat) * 111_200, (a.lon - b.lon) * 78_000);

/** Riconosce le nostre attività nei risultati: telefono, poi sito, poi nome (se simile, solo se è anche vicino). A parità vince la prima dell'elenco. */
export function abbina(risultati: Risultato[], attivita: Conosciuta[], comune?: string, categoria?: string): Risultato[] {
  if (risultati[0]?.evidenza === "risposta") {
    const locali = attivita.filter(a => !comune || a.comune === comune);
    const settori = new Set(locali.filter(a => categoria && a.categoria === categoria).map(a => a.settore));
    return abbinaRisposta(risultati, locali.filter(a => !settori.size || settori.has(a.settore)), comune);
  }
  return risultati.map((r) => {
    const tel = cifre(r.telefono), nome = lettere(r.nome);
    const stesso = (a: Conosciuta) => {
      const n = lettere(a.nome), lontana = r.lat != null && r.lon != null ? metri(a, { lat: r.lat, lon: r.lon }) : null;
      if (n === nome) return lontana == null || lontana < 3000; // «Bar Sport» c'è in ogni comune
      return lontana != null && lontana < 400 && Math.min(n.length, nome.length) >= 6 && (n.includes(nome) || nome.includes(n));
    };
    const perTelefono = tel.length > 5 ? attivita.filter((a) => cifre(a.telefono) === tel || cifre(a.cellulare) === tel) : [];
    const perSito = r.dominio ? attivita.filter((a) => !a.catena && host(a.sito?.split("/")[0]) === r.dominio) : [];
    const candidati = perTelefono.length ? perTelefono : perSito;
    const id = (candidati.find(stesso) ?? candidati[0] ?? attivita.find(stesso))?.id;
    return id ? { ...r, attivita: id } : r;
  });
}

const paroleIntere = (s: string) => " " + s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim() + " ";
const dominioSito = (s?: string | null) => s && host(s.replace(/^https?:\/\//i, "").split(/[/?#]/)[0]);

/** Un nome nel testo e un dominio tra le fonti sono due segnali distinti. Evita gli omonimi locali. */
function abbinaRisposta([risposta, ...fonti]: Risultato[], locali: Conosciuta[], comune?: string) {
  const testo = paroleIntere(risposta.nome.replace(/https?:\/\/\S+|\b[\w.-]+\.[a-z]{2,}\b/gi, " "));
  const nomi = new Map<string, Conosciuta | null>(), siti = new Map<string, Conosciuta | null>();
  for (const a of locali) {
    const nome = paroleIntere(a.nome), sito = dominioSito(a.sito);
    if (nome.trim().length >= 4) nomi.set(nome, nomi.has(nome) ? null : a);
    if (sito && !a.catena) siti.set(sito, siti.has(sito) ? null : a);
  }
  const citate: Risultato[] = [];
  // Il toponimo da solo e il frammento di un nome più lungo non identificano un locale.
  let residuo = testo;
  const luogo = paroleIntere(comune ?? "");
  for (const [nome, a] of [...nomi].sort(([x], [y]) => y.length - x.length)) {
    if (!residuo.includes(nome)) continue;
    if (a && !luogo.includes(nome)) citate.push({ evidenza: "nome", nome: a.nome, attivita: a.id, posto: 0 });
    residuo = residuo.replaceAll(nome, " | ");
  }
  return [risposta, ...citate, ...fonti.map(f => {
    const a = f.dominio && siti.get(f.dominio);
    return a ? { ...f, attivita: a.id } : f;
  })];
}
