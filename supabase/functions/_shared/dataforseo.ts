// Le quattro ricerche che facciamo su DataForSEO: che cosa chiediamo, quanto costa, come leggiamo la risposta.
export type Tipo = "mappa" | "google" | "chatgpt" | "volumi";

/** Costo previsto in dollari (listino di dicembre 2026). Quello vero arriva con la risposta. */
export const PREZZI: Record<Tipo, number> = { mappa: 0.002, google: 0.006, chatgpt: 0.004, volumi: 0.09 };
export const NOMI: Record<Tipo, string> = { mappa: "Google Maps", google: "Google", chatgpt: "ChatGPT", volumi: "Ricerche al mese" };

export const parola = (categoria: string, comune: string) => `${categoria} ${comune}`;

export interface Risultato {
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
export function richiesta(tipo: Tipo, parole: string[], centro: { lat: number; lon: number }): [string, Record<string, unknown>] {
  const [keyword] = parole, punto = `${centro.lat.toFixed(5)},${centro.lon.toFixed(5)}`;
  switch (tipo) {
    // search_places spento: altrimenti le ricerche locali possono finire in un'altra zona (documentazione DataForSEO).
    case "mappa":
      return ["serp/google/maps/live/advanced", { keyword, location_coordinate: `${punto},13z`, language_code: "it", depth: 100, search_places: false }];
    case "google":
      return ["serp/google/organic/live/advanced", { keyword, location_coordinate: `${punto},200`, language_code: "it", depth: 10, load_async_ai_overview: true }];
    case "chatgpt":
      return ["ai_optimization/chat_gpt/llm_scraper/live/advanced", { keyword: `Mi consigli ${keyword}?`, location_code: 2380, language_code: "it", force_web_search: true }];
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

export interface Conosciuta {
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
export function abbina(risultati: Risultato[], attivita: Conosciuta[]): Risultato[] {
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
