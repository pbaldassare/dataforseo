import assert from "node:assert/strict";
import { test } from "node:test";
import { estraneo, leggi, pubblico, recapiti, valuta, vietato } from "../supabase/functions/_shared/analisi.ts";
import { CONTROLLI, problemi, voto } from "../supabase/functions/_shared/controlli.ts";
import { abbina, leggiRisultati, parola, PREZZI, richiesta, type Risultato } from "../supabase/functions/_shared/dataforseo.ts";
import { attivita } from "./banco.ts";

const pagina = (html: string, altro = {}) => ({ url: "https://studiorossi.it/", html, noindex: false, robots: "", sitemap: true, ...altro });
const buona = pagina(`<!doctype html><html lang="it"><head><title>Studio Rossi, dentista a Desenzano del Garda</title>
<meta name="description" content="Dentista a Desenzano del Garda: igiene, impianti e ortodonzia per tutta la famiglia."><meta name="viewport" content="width=device-width, initial-scale=1">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Dentist","name":"Studio Rossi","address":{"@type":"PostalAddress"},}]}</script></head>
<body><h1>Dentista a Desenzano</h1><h2>Chi siamo</h2><p>${"parola ".repeat(160)}</p><h2>Quanto costa una visita?</h2><h3>Come si prenota?</h3>
<a href="tel:+390309140000">030 9140000</a><a href="https://instagram.com/x">Instagram</a><footer>Via Roma 1,<div>25015 Desenzano</div> Lun-Ven 9:00-18:00</footer></body></html>`);

test("una pagina completa prende 10, una vuota mostra che cosa manca", () => {
  const ok = valuta(buona, "Salute");
  assert.deepEqual(Object.entries(ok).filter(([, e]) => e.ok === false), []);
  assert.deepEqual(Object.keys(ok).sort(), CONTROLLI.map((c) => c.id).sort());
  assert.deepEqual([voto(ok, "seo"), voto(ok, "geo"), voto(ok, "aeo")], [10, 10, 10]);

  const no = valuta(pagina("<title>Home</title><body><p>Benvenuti</p>", { url: "http://x.it/", robots: "User-agent: OAI-SearchBot\nDisallow: /", sitemap: false }), "Alloggi");
  assert.deepEqual([no.titolo.ok, no.https.ok, no.bot_ai.ok, no.lingue.ok, no.orari.ok], [false, false, false, false, null]);
  assert.match(no.bot_ai.nota!, /ChatGPT/);
  assert.deepEqual(problemi(no).map((p) => p.area), ["seo", "geo", "aeo"]);
});

test("voti: un essenziale mancato ferma a 7, una pagina nascosta a 2, i consigli non contano", () => {
  const ok = valuta(buona, "Salute"), con = (...no: string[]) => ({ ...ok, ...Object.fromEntries(no.map((id) => [id, { ok: false }])) });
  const voti = (e: typeof ok) => (["seo", "geo", "aeo"] as const).map((x) => voto(e, x));
  assert.deepEqual(voti(con("localita")), [7, 10, 10]);
  assert.deepEqual(voti(con("indicizzabile")), [2, 2, 10]);
  assert.deepEqual(voti(con("sitemap")), [10, 10, 10]);
  assert.deepEqual(voti(con("dati_strutturati", "domande")), [10, 9, 9]);
  assert.equal(voto(con("velocita"), "seo"), 9);
  // Il consiglio si racconta solo se non c'è di meglio.
  assert.deepEqual(problemi(con("sitemap", "profili", "chi_siamo", "domande")).map((p) => p.id), ["profili", "domande", "chi_siamo"]);
  assert.deepEqual(problemi(con("sitemap")).map((p) => p.id), ["sitemap"]);
});

test("orari: giorni e ore veri, non i prezzi", () => {
  const orari = (testo: string) => valuta(pagina(`<body><p>${"parola ".repeat(160)}</p><p>${testo}</p>`), "Salute").orari.ok;
  for (const si of ["Dal Lunedì al Sabato dalle 9:00 alle 12:30", "Lun-Ven 9.00-18.00", "9:00 - 18:00 lunedì", "Monday to Friday 9:00", "Orari 9-12", "Domenica su appuntamento 10:30"]) assert.equal(orari(si), true, si);
  for (const no of ["Vendita Villa 2.330.000 €", "Prezzo Min 1.000 € 5.000 €", "Marmo 12.50", "Vendita casa 1.20"]) assert.equal(orari(no), false, no);
});

test("se il testo compare solo con JavaScript non si dice che manca", () => {
  const e = valuta(pagina('<title>Hotel Sole a Desenzano</title><div id="root"></div><script src="app.js"></script>'), "Alloggi");
  assert.deepEqual([e.titolo.ok, e.testo.ok, e.h1.ok, e.contatti.ok, e.telefono.ok, e.descrizione.ok], [true, false, null, null, null, null]);
  assert.deepEqual([e.descrizione.nota, e.contatti.nota], [undefined, undefined]);
});

test("segue le pagine di passaggio; vuote, parcheggiate e chiuse non prendono voti", async () => {
  const vero = globalThis.fetch, testo = "<title>Rossi</title><p>" + "parola ".repeat(60);
  const rete: Record<string, string> = {
    "https://js.it/": `<script>window.location = 'http://www.nuovo.it/casa'</script>`, "http://www.nuovo.it/casa": testo + "nuovo",
    "https://meta.it/": `<meta content='0; URL="home.html"' http-equiv=refresh>`, "https://meta.it/home.html": testo + "meta",
    "https://porta.it/": "<p>vecchio server", "https://www.porta.it/": testo + "porta",
    "https://codice.it/": `<script src="a.js"></script><script>location = "/login?da=" + location.href</script>`,
    "https://parcheggio.it/": `<title>Redirecting...</title>Loading<script>x("https://router.parklogic.com/")</script>`,
    "https://vuoto.it/": "<title>vuoto.it</title>", "https://chiusa.it/": "<p>CESSATA ATTIVITA' dal 31/03",
    "https://pozzo.it/": "<div>".repeat(3000) + testo, "https://lunga.it/": "<br>".repeat(3000) + testo + "lunga",
  };
  globalThis.fetch = (async (u: string) => (rete[u] ? new Response(rete[u], { headers: { "content-type": "text/html" } }) : new Response("", { status: 404 }))) as typeof fetch;
  try {
    const esito = async (sito: string) => { const p = await leggi(sito); return "motivo" in p ? p.motivo : p.html.trim().split(" ").at(-1); };
    assert.deepEqual(await Promise.all(["js.it", "meta.it", "porta.it", "codice.it", "parcheggio.it", "vuoto.it", "chiusa.it", "nulla.it", "pozzo.it", "lunga.it"].map(esito)), ["nuovo", "meta", "porta", "location.href</script>", "In costruzione o in vendita", "Pagina iniziale vuota", "Attività chiusa", "Pagina non trovata", "Pagina non trovata", "lunga"]);
  } finally {
    globalThis.fetch = vero;
  }
});

test("email e cellulari: prima quelli del dominio, niente esempi, PEC o indirizzi protetti", async () => {
  const di = (html: string, contatti?: string) => Object.values(recapiti({ url: "https://www.rossi.it/", html, contatti }));
  assert.deepEqual(di('<input placeholder="x" value="nome@email.it"><img src="logo@2x.png"> rossi@pec.it rossi@legalmail.it <a href="/cdn-cgi/l/email-protection#ab12">[email&#160;protected]</a> P.IVA 03331234567 IT60X3331234567'), [null, null]);
  assert.deepEqual(di('<p>Sito di info@agenzia.com</p><a href="mailto:%20Rossi.Hotel@gmail.com?subject=x">scrivi</a> <a href="tel:0039 333-123 4567">chiama</a>'), ["rossi.hotel@gmail.com", "+393331234567"]);
  assert.deepEqual(di("rossi@gmail.com<b>Tel. 030 9141234</b>", "<div>info@rossi.com</div><div>Cell.333/1234567</div>"), ["info@rossi.com", "+393331234567"]);
  assert.deepEqual(di('<script type="application/ld+json">{"email":"mailto:a@rossi.it","telephone":"+39 393 1234567"}</script>'), ["a@rossi.it", "+393931234567"]);
  assert.deepEqual(di('<a href="https://wa.me/393401234567">WhatsApp</a>'), [null, "+393401234567"]);

  const vero = globalThis.fetch, chieste: string[] = [];
  globalThis.fetch = (async (u: string) => (chieste.push(u), u === "https://rossi.it/" ? new Response(`<title>Rossi</title><p>${"parola ".repeat(60)}<a href="https://altro.it/contatti">x</a><a href="/contatti">Contatti</a>`, { headers: { "content-type": "text/html" } }) : u.endsWith("/contatti") ? new Response("<html>info@rossi.it") : new Response("", { status: 404 }))) as typeof fetch;
  try {
    const p = await leggi("rossi.it");
    assert.equal("motivo" in p ? p.motivo : recapiti(p).email, "info@rossi.it");
    assert.ok(!chieste.some((u) => u.includes("altro.it")), "non esce dal sito");
  } finally {
    globalThis.fetch = vero;
  }
});

test("robots.txt: vale il gruppo più preciso e Allow vince", () => {
  assert.equal(vietato("User-agent: *\nDisallow: /admin", "Googlebot"), false);
  assert.equal(vietato("User-agent: *\nDisallow: /", "Googlebot"), true);
  assert.equal(vietato("User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow:", "Googlebot"), false);
  assert.equal(vietato("User-agent: GPTBot\nUser-agent: PerplexityBot\nDisallow: /", "PerplexityBot"), true);
  assert.equal(vietato("User-agent: *\nDisallow: /\nAllow: /", "bingbot"), false);
});

test("siti che non sono dell'attività e indirizzi interni", () => {
  assert.equal(estraneo(buona, attivita("a")), null);
  assert.match(estraneo(pagina("<p>" + "online casino bonus ".repeat(20) + "</p>"), attivita("a"))!, /casinò/);
  assert.match(estraneo(pagina("<p>" + "restaurante em Porto Alegre ".repeat(20) + "</p>"), attivita("a"))!, /altri/);
  for (const u of ["http://127.0.0.1/", "http://169.254.169.254/", "http://localhost/", "http://db.internal/", "https://x.it:8080/", "file:///etc/passwd"]) assert.equal(pubblico(u), false, u);
  assert.equal(pubblico("https://www.studio-rossi.it/it/"), true);
});

test("DataForSEO: legge le risposte e riconosce le attività per telefono, sito e nome vicino", () => {
  const mappa = leggiRisultati("mappa", [{ items: [
    { type: "maps_search", rank_group: 1, title: "Dott. Rossi", phone: "+39 030 914 0000", domain: "altro.it", latitude: 45.47, longitude: 10.53, rating: { value: 4.5, votes_count: 20 } },
    { type: "maps_paid_item", rank_group: 1, title: "Annuncio" },
    { type: "maps_search", rank_group: 2, title: "Hotel Sole Desenzano", domain: null, latitude: 45.47, longitude: 10.531 },
    { type: "maps_search", rank_group: 3, title: "Hotel Sole Verona", latitude: 45.43, longitude: 10.99 },
  ] }]) as Risultato[];
  const nostre = [attivita("a"), attivita("h", { nome: "Hotel Sole", telefono: null, sito: "hotelsole.it" }), attivita("k", { nome: "Catena", telefono: null, sito: "catena.it", catena: true })];
  assert.deepEqual(abbina(mappa, nostre).map((r) => [r.posto, r.attivita]), [[1, "a"], [2, "h"], [3, undefined]]);

  const google = leggiRisultati("google", [{ items: [{ type: "organic", rank_group: 1, title: "Negozi in Italia", domain: "www.catena.it" }, { type: "organic", rank_group: 2, title: "Sole", domain: "www.hotelsole.it" }, { type: "ai_overview", references: [{ domain: "studiorossi.it", title: "Studio" }] }] }]) as Risultato[];
  assert.deepEqual(abbina(google, nostre).map((r) => [r.posto, r.ai, r.attivita]), [[1, undefined, undefined], [2, undefined, "h"], [1, true, "a"]]);

  const mascherati = leggiRisultati("google", [{ items: [{ type: "organic", rank_group: 1, domain: "google.com", breadcrumb: "https://www.hotelsole.it › camere" }, { type: "organic", rank_group: 2, domain: "google.com" }] }]) as Risultato[];
  assert.deepEqual(mascherati.map((r) => r.dominio), ["hotelsole.it", undefined]);

  const chat = leggiRisultati("chatgpt", [{ items: [{ type: "chat_gpt_local_businesses", items: [{ title: "Hotel Sole", domain: "www.hotelsole.it", reviews_count: 9 }] }], sources: [{ domain: "hotelsole.it", title: "doppione" }, { domain: "tripadvisor.it", title: "TripAdvisor" }] }]) as Risultato[];
  assert.deepEqual(chat.map((r) => [r.posto, r.dominio]), [[1, "hotelsole.it"], [2, "tripadvisor.it"]]);
  assert.deepEqual(leggiRisultati("volumi", [{ keyword: "bar Desenzano del Garda", search_volume: 90 }]), [{ parola: "bar Desenzano del Garda", volume: 90 }]);
  assert.equal(leggiRisultati("mappa", null).length, 0);
  assert.equal((richiesta("volumi", Array(1500).fill(parola("bar", "Sirmione")), { lat: 45.5, lon: 10.6 })[1].keywords as string[]).length, 1000);
  assert.ok(Object.values(PREZZI).every((p) => p > 0));
});
