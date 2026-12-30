// Legge le pagine dichiarate nella mappa del sito e annota titolo, descrizione, H1, canonical, dati strutturati e tempi.
// npm run tecnica -- <sito> <cartella in dati/report/sorgenti>. Poche richieste insieme, per non pesare sul sito.
import { load } from "cheerio";
import { writeFileSync } from "node:fs";

const [sito, cartella] = process.argv.slice(2);
if (!sito || !cartella) throw new Error("Uso: npm run tecnica -- <indirizzo del sito> <cartella>");
const CAMPIONE = 100; // shortcut: delle mappe con più di 400 pagine se ne leggono 100, distribuite; alzarlo per un conteggio completo
const prendi = (u: string) => fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; analisi-sito)" }, signal: AbortSignal.timeout(20_000) });
const loc = async (u: string) => [...(await (await prendi(u)).text()).matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]\s]+)/g)].map((m) => m[1].replaceAll("&amp;", "&"));

const indice = await loc(new URL("/sitemap_index.xml", sito).href);
const mappe = await Promise.all(indice.map(async (m) => ({ mappa: m.split("/").pop()!, pagine: await loc(m) })));
const coda = mappe.flatMap(({ mappa, pagine }) => {
  const passo = pagine.length > 400 ? pagine.length / CAMPIONE : 1;
  return Array.from({ length: Math.floor(pagine.length / passo) }, (_, i) => ({ mappa, url: pagine[Math.floor(i * passo)] }));
});
const righe: Record<string, unknown>[] = [];
let prossimo = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (prossimo < coda.length) {
    const { mappa, url } = coda[prossimo++], inizio = Date.now();
    try {
      const r = await prendi(url), html = await r.text(), $ = load(html);
      const tipi = $('script[type="application/ld+json"]').toArray().flatMap((s) => [...$(s).text().matchAll(/"@type"\s*:\s*"([^"]+)"/g)].map((m) => m[1]));
      righe.push({
        mappa, url, stato: r.status, finale: r.url, ms: Date.now() - inizio, byte: html.length, lingua: $("html").attr("lang") ?? null,
        titolo: $("head title").first().text().trim(), descrizione: $('meta[name="description"]').attr("content")?.trim() ?? "",
        h1: $("h1").toArray().map((h) => $(h).text().trim()).filter(Boolean), canonical: $('link[rel="canonical"]').attr("href") ?? null,
        noindex: /noindex/i.test($('meta[name="robots"]').attr("content") ?? "") || /noindex/i.test(r.headers.get("x-robots-tag") ?? ""),
        hreflang: $('link[rel="alternate"][hreflang]').length, tipi: [...new Set(tipi)],
        parole: $("body").clone().find("script,style,noscript").remove().end().text().split(/\s+/).filter(Boolean).length,
        immagini: $("img").length, senza_alt: $("img:not([alt])").length,
      });
    } catch (e) {
      righe.push({ mappa, url, errore: String(e) });
    }
  }
}));
writeFileSync(`dati/report/sorgenti/${cartella}/tecnica.json`, JSON.stringify({ giorno: new Date().toISOString(), mappe: mappe.map((m) => [m.mappa, m.pagine.length]), righe }));
console.log(`Lette ${righe.length} pagine su ${mappe.reduce((n, m) => n + m.pagine.length, 0)} dichiarate, errori ${righe.filter((r) => r.errore).length}.`);
