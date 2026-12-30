// Legge la pagina iniziale di un sito e applica i controlli. Gira sia nella funzione Supabase (Deno) sia in Node.
import { load } from "cheerio/slim";
import type { Esiti } from "./controlli.ts";

// Nome onesto e senza «compatible»: alcuni fornitori respingono quella forma.
const NAVIGATORE = "AnalisiSitiLocali/1.0";
const MASSIMO = 8_000_000;
const TURISTICI = ["Alloggi", "Ristorazione e bar", "Auto, viaggi e trasporti", "Sport e tempo libero", "Arte e intrattenimento"];
/** I programmi che decidono se il sito compare nelle risposte, non quelli che addestrano i modelli. */
const AI = { "OAI-SearchBot": "ChatGPT", PerplexityBot: "Perplexity", "Claude-SearchBot": "Claude", bingbot: "Bing e Copilot" };

export interface Pagina {
  url: string;
  html: string;
  noindex: boolean;
  robots: string;
  sitemap: boolean;
  /** La pagina dei contatti, letta solo se in quella iniziale manca un'email o un cellulare. */
  contatti?: string;
}

/** Solo indirizzi pubblici: un sito non deve poter mandare la funzione verso la rete interna. */
export function pubblico(url: string) {
  const { protocol, hostname, port } = new URL(url);
  return /^https?:$/.test(protocol) && !port && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/i.test(hostname) && !/\.(local|internal|localhost|home|lan)$/i.test(hostname);
}

/** Elementi che non ne contengono altri. */
const VUOTI = /^<(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)\b|\/>$/i;
/** Migliaia di elementi uno dentro l'altro bloccherebbero cheerio per minuti (GHSA-qx47-vpjg-465w): le pagine vere lette finora arrivano a 700. */
function troppoAnnidata(html: string) {
  let livelli = 0;
  for (const [tag] of html.matchAll(/<\/?[a-z][^<>]*>?/gi)) if ((livelli += tag[1] === "/" ? -1 : VUOTI.test(tag) ? 0 : 1) > 2000) return true;
  return false;
}

async function scarica(url: string, attesa: number) {
  const segnale = AbortSignal.timeout(attesa);
  for (let salti = 0; salti < 8; salti++) {
    if (!pubblico(url)) throw new Error("indirizzo non pubblico");
    const r = await fetch(url, { redirect: "manual", signal: segnale, headers: { "User-Agent": NAVIGATORE, "Accept-Language": "it-IT,it;q=0.9", Accept: "text/html,application/xhtml+xml,*/*;q=0.8" } });
    const altrove = r.status >= 300 && r.status < 400 && r.headers.get("location");
    if (altrove) {
      await r.body?.cancel();
      url = new URL(altrove, url).href;
      continue;
    }
    const pezzi: Uint8Array[] = [];
    let letti = 0;
    for await (const p of r.body ?? []) {
      pezzi.push(p);
      if ((letti += p.length) > MASSIMO) break;
    }
    const byte = new Uint8Array(letti);
    pezzi.reduce((i, p) => (byte.set(p, i), i + p.length), 0);
    const inizio = new TextDecoder("latin1").decode(byte.subarray(0, 3000));
    const codifica = (r.headers.get("content-type") ?? "").match(/charset=["']?([\w-]+)/i)?.[1] ?? inizio.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
    let testo: string;
    try {
      testo = new TextDecoder(codifica).decode(byte);
    } catch {
      testo = new TextDecoder().decode(byte);
    }
    if (troppoAnnidata(testo)) throw new Error("pagina troppo annidata");
    return { url, stato: r.status, testo, tipo: r.headers.get("content-type") ?? "", robots: r.headers.get("x-robots-tag") ?? "" };
  }
  throw new Error("troppi rimandi");
}

const base = (host: string) => host.replace(/^www\./, "");

/** Sotto questa soglia la pagina è vuota, di passaggio o scritta da JavaScript. */
const POCHE = 50;
const inParole = (testo: string) => (testo.match(/[\p{L}\p{N}]{2,}/gu) ?? []).length;
function conta(html: string) {
  const $ = load(html);
  $("script,style,template,noscript,svg,title").remove();
  return inParole($.root().text());
}

/** Dove porta una pagina che manda subito altrove (meta refresh o JavaScript), se porta altrove. */
function salto(html: string) {
  const $ = load(html);
  const meta = $('meta[http-equiv="refresh" i]').not("noscript *").first().attr("content")?.match(/^\s*[0-5]\s*[;,]\s*url\s*=\s*["']?([^"'\s]+)/i);
  if (meta || conta(html) >= POCHE) return meta?.[1];
  const js = $("script:not([src])").toArray().map((x) => $(x).text()).join("\n");
  return (js.match(/\blocation(?:\.href)?\s*=\s*["']([^"'\s]+)["'](?!\s*\+)/) ?? js.match(/\blocation\.(?:replace|assign)\(\s*["']([^"'\s]+)["']\s*\)/))?.[1];
}

/** Scarica pagina iniziale, robots.txt e sitemap. Se il sito non si può analizzare restituisce il motivo. */
export async function leggi(sito: string, attesa = 9000): Promise<Pagina | { motivo: string }> {
  const [host, ...percorso] = sito.split("/");
  type Risposta = Awaited<ReturnType<typeof scarica>>;
  let r: Risposta | undefined, certificato = false;
  for (const prova of [`https://${host}`, `https://www.${host}`, `http://${host}`, `http://www.${host}`]) {
    try {
      const t = await scarica([prova, ...percorso].join("/") + "/", attesa);
      // Una pagina quasi vuota può essere solo la porta sbagliata: con o senza www cambia.
      if (!r || t.stato < 400 && (r.stato >= 400 || conta(t.testo) > conta(r.testo))) r = t;
      if (r.stato < 400 && conta(r.testo) >= POCHE) break;
    } catch (e) {
      // Si prova l'indirizzo successivo. Node e Deno descrivono l'errore in modo diverso.
      certificato ||= /CERT|SIGNATURE|certificate/.test(`${e} ${(e as Error).cause} ${((e as Error).cause as { code?: string })?.code}`);
    }
  }
  if (!r) return { motivo: certificato ? "Certificato di sicurezza non valido" : "Non risponde" };
  let visti = r.testo;
  for (let i = 0; i < 3 && r.stato < 400; i++) {
    const dove = salto(r.testo), meta: string | undefined = dove && URL.parse(dove, r.url)?.href;
    const t: Risposta | null = meta ? await scarica(meta, attesa).catch(() => null) : null;
    if (!t || t.stato >= 400) break;
    visti += t.testo;
    r = t;
  }
  if ([401, 403, 405, 406, 429, 503].includes(r.stato) || /<title>\s*(just a moment|attention required|access denied|un momento)|checking if you.re a real user|^\s*country not allowed/i.test(r.testo)) return { motivo: "Blocca la lettura automatica" };
  if (r.stato >= 400) return { motivo: "Pagina non trovata" };
  if (!/html/i.test(r.tipo) && !/<html/i.test(r.testo)) return { motivo: "Pagina non trovata" };

  const arrivo = base(new URL(r.url).hostname);
  if (arrivo !== "sites.google.com" && /(^|\.)(facebook|instagram|booking|airbnb|tripadvisor|google|linktr|stay22|paginegialle|thefork)\./.test(arrivo)) return { motivo: `Rimanda a ${arrivo}` };
  const $ = load(r.testo);
  $("script,style,template").remove();
  const testo = $.root().text().replace(/\s+/g, " ");
  const titolo = $("title").first().text().trim(), parole = conta(r.testo);
  if (testo.length < 3000 && /cessata attivit|attivit[aà]'? [eè]'? (stata )?(chiusa|cessata)/i.test(testo)) return { motivo: "Attività chiusa" };
  if (/parklogic|courtesy\.register\.it|sedoparking|parkingcrew|[?&]ch=1&js=|["']\/lander["']/i.test(visti) && parole < POCHE || /UnderConstructionPage/.test(r.testo) || r.url.includes("/wp-admin/install.php") || testo.length < 3000 && /dominio (è )?in vendita|domain (is )?for sale|buy this domain|parked|sito (web )?in (costruzione|allestimento|manutenzione)|under construction|undergoing maintenance|coming soon|website is (coming|under)|prossimamente online|index of \/|dominio (è stato )?(registrato|scaduto)|domain (has )?expired|account suspended|(momentaneamente|temporaneamente) (non disponibile|sospes|fuori servizio)|temporarily unavailable|default web ?(site )?page|web server's default page|database connection|connessione al database|welcome to nginx|apache2? (ubuntu )?default/i.test(titolo + " " + testo))
    return { motivo: "In costruzione o in vendita" };
  if (parole < POCHE && base(titolo.toLowerCase()) === base(host.toLowerCase()) || parole < 15 && !/<script[^>]+src/i.test(r.testo) && $("img").length < 3 && $("a").length < 5) return { motivo: "Pagina iniziale vuota" };

  const origine = new URL(r.url).origin;
  const file = (nome: string) => scarica(origine + nome, attesa).then((f) => (f.stato === 200 ? f.testo : ""), () => "");
  const robots = await file("/robots.txt").then((t) => (/<html|<!doctype/i.test(t) ? "" : t));
  let sitemap = /^\s*sitemap\s*:/im.test(robots);
  for (const nome of ["/sitemap.xml", "/sitemap_index.xml"]) sitemap ||= /<(urlset|sitemapindex)[\s>]/i.test(await file(nome));
  const p: Pagina = { url: r.url, html: r.testo, noindex: /noindex|none/i.test(r.robots), robots, sitemap };
  const trovati = recapiti(p);
  if ((!trovati.email || !trovati.cellulare) && !vietato(robots, "AnalisiSitiLocali")) {
    const dove = $("a[href]").toArray().filter((x) => /contatt|contact|kontakt|dove[\s_-]*siamo/i.test($(x).text() + " " + x.attribs.href)).map((x) => URL.parse(x.attribs.href, r!.url))
      .find((u) => u && /^https?:$/.test(u.protocol) && base(u.hostname) === arrivo && u.href.split("#")[0] !== r!.url);
    if (dove) p.contatti = await scarica(dove.href, attesa).then((c) => (c.stato < 400 && /<html/i.test(c.testo) ? c.testo : undefined), () => undefined);
  }
  return p;
}

const LIBERE = /@(gmail|googlemail|libero|hotmail|outlook|live|yahoo|ymail|virgilio|alice|tiscali(net)?|tin|icloud|me|mac|fastwebnet|email|inwind|iol|msn|aol|gmx|web|t-online|proton(mail)?|teletu|vodafone)\.[a-z.]+$/;
/** Esempi nei moduli, immagini, servizi tecnici. */
const FINTE = /^(nome|cognome|nome\.?cognome|mario\.?rossi|name|your\w*|tu[ao]\w*|esempio|example|user\w*|utente|test|john\w*|x+|e?mail|indirizzo|privacy|dpo|abuse|no-?reply|postmaster|webmaster)@|@(example|esempio|domain|dominio|tuo\w*|your\w*|my(site|domain|company)|sito|site|company|azienda|test|x+)\.|sentry|wixpress|mailtobook|\.(png|jpe?g|gif|webp|svg|avif|ico|css|js)$/;
/** La posta certificata serve agli atti, non ai contatti commerciali. */
const PEC = /^pec\b|@(.*\.)?(pec[\w-]*|[\w-]*pec)\.|legalmail|postacert/;

/** Il dominio di un'email, se è suo e non di un servizio di posta. */
export const dominioProprio = (email: string | null) => (email && !LIBERE.test(email) && !PEC.test(email) ? email.split("@")[1] : null);

/** Email e cellulare scritti in chiaro sul sito. Gli indirizzi nascosti ai programmi restano nascosti. */
export function recapiti(p: Pick<Pagina, "url" | "html" | "contatti">) {
  const email: string[] = [], numeri: string[] = [];
  for (const html of [p.html, p.contatti]) {
    if (!html) continue;
    const $ = load(html);
    for (const n of datiStrutturati($('script[type="application/ld+json" i]').toArray().map((x) => $(x).text())).nodi) {
      email.push(String(n.email ?? ""));
      numeri.push(String(n.telephone ?? ""));
    }
    for (const x of $("a[href]").toArray()) {
      const href = decodeURI_(x.attribs.href).trim();
      if (/^mailto:/i.test(href)) email.push(href.split("?")[0]);
      else if (/^(tel|callto):/i.test(href)) numeri.push(href);
      else if (/wa\.me|whatsapp/i.test(href)) numeri.push(href.match(/(?:wa\.me\/|phone=)\D{0,3}(\d{9,14})/i)?.[1] ?? "");
    }
    $("script,style,template,noscript,svg").remove();
    $("*").after(" ");
    const testo = $.root().text();
    email.push(testo);
    numeri.push(...(testo.match(/(?<!\w|\d[\s./-])(?:(?:\+|00)\s?39[\s./-]?)?\(?3\d{2}\)?(?:[\s./-]?\d){7}(?!\d)/g) ?? []));
  }
  const nome = (dominio: string) => dominio.split(".").at(-2);
  const suo = nome(new URL(p.url).hostname);
  const buone = [...new Set(email.flatMap((x) => x.toLowerCase().match(/[a-z0-9][\w.+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,15}(?![\w-])/g) ?? []))].filter((x) => !FINTE.test(x) && !PEC.test(x));
  // Prima quelle del suo dominio, poi la posta gratuita; gli uffici interni solo se non c'è altro.
  const conto = (x: string) => (nome(x.split("@")[1]) === suo ? 0 : LIBERE.test(x) ? 2 : 4) + Number(/^(job|lavor|cv|curric|risorse|hr|recruit|selezion|support|assisten|fattur|ammini|marketing|ordini|customer|online)/.test(x));
  const cellulari = numeri.map((x) => x.replace(/\D/g, "").replace(/^00/, "").replace(/^39(?=\d{9,10}$)/, "")).filter((x) => /^3\d{8,9}$/.test(x));
  return { email: buone.sort((a, b) => conto(a) - conto(b))[0] ?? null, cellulare: cellulari[0] ? "+39" + cellulari[0] : null };
}

/** I quattro comuni e le frazioni che i siti nominano da sole. */
const LUOGHI = "desenzano|rivoltella|san martino della battaglia|sirmione|colombare|peschiera|lonato|barcuzzi";
const lettere = (t: string) => t.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const GENERICHE = /^(desenzano|sirmione|peschiera|lonato|garda|lago|hotel|ristorante|trattoria|pizzeria|osteria|studio|dott|dottssa|agenzia|centro|societa|casa|appartamento|appartamenti|negozio|store|shop|bar|snc|srls?|spa|sas|italia|della|dello|delle|degli|with|and)$/;

/** Il sito letto parla davvero di questa attività? Se no, restituisce il motivo. «severo»: che nomini la zona non basta. */
export function estraneo(p: Pagina, a: { nome: string; telefono: string | null; cellulare: string | null }, severo = false) {
  const $ = load(p.html);
  $("script,style,template,svg").remove();
  const testo = $.root().text();
  if ((testo.match(/casin[oò]s?\b|scommess|bookmaker|\bbetting|\bgambling|\btogel|\bjudi\b|\bgacor\b|\bpoker\b/gi) ?? []).length >= 8) return "Contiene pubblicità di casinò";
  if (!severo && (new RegExp(`${LUOGHI}|garda|2501\\d|37019|brescia|verona|padenghe`, "i").test(p.html) || testo.trim().length < 400)) return null;
  if (/store[\s_-]?(locator|finder)|trova[\s_-]*(il|un|la|una|lo)?[\s_-]*(tuo|tua)?[\s_-]*(negozio|punto|store|agenzia|filiale)|punti[\s_-]vendita/i.test(p.html)) return "Sito nazionale, non della sede";
  const cifre = p.html.replace(/[\s./()-]/g, ""), tutto = lettere(testo);
  if ([a.telefono, a.cellulare].some((t) => t && cifre.includes(t.slice(3)))) return null;
  const parole = a.nome.split(/[^\p{L}\p{N}]+/u).map(lettere).filter((x) => x.length > 3 && !GENERICHE.test(x));
  return parole.length && !parole.some((x) => tutto.includes(x)) ? "Da verificare: sembra il sito di altri" : null;
}

/** Vero se robots.txt vieta la pagina iniziale a questo programma. */
export function vietato(robots: string, programma: string) {
  const gruppi: { nomi: string[]; regole: [string, string][] }[] = [];
  let inNomi = false;
  for (const riga of robots.split(/\r?\n/)) {
    const [, chiave, valore] = riga.replace(/#.*/, "").match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i) ?? [];
    if (!chiave) continue;
    if (/user-agent/i.test(chiave)) {
      if (!inNomi) gruppi.push({ nomi: [], regole: [] });
      gruppi.at(-1)!.nomi.push(valore.toLowerCase());
      inNomi = true;
    } else {
      inNomi = false;
      gruppi.at(-1)?.regole.push([chiave.toLowerCase(), valore]);
    }
  }
  const nome = programma.toLowerCase();
  const suoi = gruppi.filter((g) => g.nomi.includes(nome));
  const regole = (suoi.length ? suoi : gruppi.filter((g) => g.nomi.includes("*"))).flatMap((g) => g.regole);
  const tocca = (tipo: string) => regole.some(([t, v]) => t === tipo && /^(\/?\*?|\/\$)$/.test(v) && v !== "");
  return tocca("disallow") && !tocca("allow");
}

type Nodo = Record<string, unknown>;
function datiStrutturati(testi: string[]) {
  const nodi: Nodo[] = [];
  let rotti = 0;
  const visita = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(visita);
    else if (x && typeof x === "object") {
      nodi.push(x as Nodo);
      Object.values(x).forEach(visita);
    }
  };
  for (const t of testi) {
    // deno-lint-ignore no-control-regex
    const pulito = t.replace(/^\s*(<!--|\/\/\s*<!\[CDATA\[|<!\[CDATA\[)|(-->|\/\/\s*\]\]>|\]\]>)\s*$/g, "").replace(/[\u0000-\u001f]+/g, " ");
    try {
      visita(JSON.parse(pulito));
    } catch {
      try {
        visita(JSON.parse(pulito.replace(/,\s*([}\]])/g, "$1").replace(/;\s*$/, "")));
      } catch {
        if (pulito.trim()) rotti++;
      }
    }
  }
  return { nodi, rotti };
}

const taglia = (t: string, n = 90) => (t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t);

export function valuta(p: Pagina, settore: string): Esiti {
  const $ = load(p.html);
  const { nodi, rotti } = datiStrutturati($('script[type="application/ld+json" i]').toArray().map((x) => $(x).text()));
  const programmi = $("script[src]").length;
  const traduttore = /gtranslate|weglot|google_translate|translate\.google|trp-language|wpml-ls|polylang|lang-switch|language-switch/i.test(p.html);
  const attributo = (sel: string, nome: string) => ($(sel).first().attr(nome) ?? "").replace(/\s+/g, " ").trim();
  const titolo = $("title").not("svg title").first().text().replace(/\s+/g, " ").trim();
  const descrizione = attributo('meta[name="description" i]', "content");
  const viewport = attributo('meta[name="viewport" i]', "content");
  const noindex = p.noindex || /noindex|none/i.test(attributo('meta[name="robots" i]', "content") + attributo('meta[name="googlebot" i]', "content"));
  const immagini = $("img").not("noscript img").toArray().map((x) => x.attribs).filter((a) => a.width !== "1" && a.height !== "1" && !/facebook\.com\/tr|pixel/i.test(a.src ?? ""));
  $("script,style,template,svg,iframe,noscript").remove();

  // Un pezzo per nodo: senza spazi in mezzo, parole di riquadri vicini si attaccherebbero.
  const pezzi: string[] = [];
  const raccogli = (n: { type: string; data?: string; children?: unknown[] }) => {
    if (n.type === "text") pezzi.push(n.data ?? "");
    n.children?.forEach((f) => raccogli(f as typeof n));
  };
  const corpo: unknown[] = $("body").length ? $("body").toArray() : $.root().toArray();
  corpo.forEach((x) => raccogli(x as never));
  const testo = pezzi.join(" ").replace(/\s+/g, " ").trim();
  const parole = inParole(testo);
  const soloJs = parole < POCHE && programmi > 0;
  // Quello che manca nella pagina vuota potrebbe comparire con JavaScript: non lo si può dire assente.
  const seVisto = (ok: boolean) => ok || (soloJs ? null : false);

  const scritto = (x: Parameters<typeof $>[0]) => $(x).text().replace(/\s+/g, " ").trim() || ($(x).find("img[alt]").attr("alt") ?? "").trim();
  const h1 = $("h1").toArray().map((x) => scritto(x)).filter(Boolean);
  const titoli = $("h2,h3,h4,h5,summary,dt").toArray().map((x) => scritto(x)).filter(Boolean);
  const link = $("a[href]").toArray().map((x) => ({ href: $(x).attr("href") ?? "", testo: scritto(x) }));
  const ha = (r: RegExp) => link.some((l) => r.test(l.href));
  const parla = (r: RegExp) => link.some((l) => r.test(l.testo) || r.test(decodeURI_(l.href))) || titoli.some((t) => r.test(t));

  const telefono = ha(/^\s*(tel|callto):/i) || /(?:\+39|0039|\b)[\s.]*(?:0\d|3\d)[\d\s./-]{6,14}\d/.test(testo);
  const indirizzo = /\b(via|viale|v\.le|piazza|p\.zza|piazzale|corso|c\.so|largo|vicolo|lungolago|localit[àa]|loc\.|strada|borgo|contrada)\s+[\p{L}\d.' ]{2,40}/iu.test(testo) && new RegExp(LUOGHI, "i").test(testo) || new RegExp(`\\b(25|37)\\d{3}\\b.{0,30}(${LUOGHI}|san martino|brescia|verona|\\b(bs|vr)\\b)`, "i").test(testo);
  const manca = [!indirizzo && "indirizzo", !telefono && "telefono"].filter(Boolean).join(" e ");
  const senzaAlt = immagini.filter((a) => !a.alt?.trim()).length;
  const bloccate = [...new Set(Object.entries(AI).filter(([bot]) => vietato(p.robots, bot)).map(([, nome]) => nome))];
  const conIndirizzo = nodi.some((n) => n.address && (n.name || n["@type"])) || $('[itemprop="address"]').length > 0;
  const tipi = [...new Set(nodi.flatMap((n) => n["@type"] ?? []).map(String))].filter((t) => /organization|localbusiness|hotel|restaurant|store/i.test(t));
  const nudo = titolo.replace(/^(home ?page|home|benvenut[oiae]( (su|a|in|nel|al|da)\b.{0,12}$)?|index|welcome)\s*([-–—|:·•»]\s*|$)/i, "").trim();
  // Giorni interi e ore vere: «Vendita 2.330.000 €» non è «ven 2.33».
  const giorni = "(?:(?:lun|mar|mer|gio|ven)(?:ed[iìí])?|sab(?:at[oi])?|dom(?:enic(?:a|he))?|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:days?)?|tutti i giorni|every ?day|feriali)(?![a-zà-ú])", ora = "\\b(?:[01]?\\d|2[0-4])[:.,][0-5]\\d(?!\\d)";
  const quando = new RegExp(`\\b${giorni}[^!?]{0,80}?${ora}|${ora}[^!?]{0,40}\\b${giorni}|\\borari?o?\\b[^!?]{0,80}?\\b\\d{1,2}([:.,]\\d{2}|\\s*(-|–|/|alle|to|bis)\\s*\\d{1,2}\\b)|h ?24\\b|24 ?(h|ore) su 24|(solo|soltanto|esclusivamente|previo|ricev\\w+|apert\\w+) (su )?appuntamento|apert[oiae] tutt[oi] (i giorni|l.anno)`, "i");
  const domande = titoli.filter((t) => /^\W*(come|quando|quant[oiae]|qual[ei]?|(che )?cos[ae]|chi|dove|perch[eéè]|poss|si pu|[eè] possibile|c.[eè]|ci sono|avete|accettate|offrite|fate|serve|devo|how|what|when|where|which|can|do|is|are|was|wie|wann|wo|kann)\b.*\?\s*$/i.test(t));

  return {
    indicizzabile: noindex ? { ok: false, nota: "La pagina contiene l'istruzione «noindex»." } : vietato(p.robots, "Googlebot") ? { ok: false, nota: "Il file robots.txt vieta l'accesso a Google." } : { ok: true },
    titolo: { ok: soloJs && !titolo ? null : nudo.length >= 8 && !/^(www\.)?[\w-]+\.\w{2,}$|^(untitled|senza titolo|nuova pagina|my ?(web)?site|il mio sito|pagina iniziale)/i.test(nudo), nota: titolo ? `Titolo attuale: «${taglia(titolo)}».` : soloJs ? undefined : "Il titolo manca." },
    localita: { ok: seVisto(new RegExp(`${LUOGHI}|\\bgarda\\b|gardasee`, "i").test([titolo, descrizione, ...h1].join(" "))) },
    mobile: { ok: seVisto(/width\s*=\s*device-width/i.test(viewport)) },
    descrizione: { ok: soloJs && !descrizione ? null : descrizione.length >= 50, nota: descrizione ? `Descrizione attuale: «${taglia(descrizione, 120)}».` : soloJs ? undefined : "La descrizione manca." },
    h1: { ok: seVisto(h1.length > 0), nota: h1[0] ? `Titolo attuale: «${taglia(h1[0])}».` : undefined },
    velocita: { ok: null }, // la misura Google: vedi velocita()
    https: { ok: p.url.startsWith("https:") },
    sitemap: { ok: p.sitemap },
    immagini: immagini.length < 3 ? { ok: null } : { ok: senzaAlt * 2 <= immagini.length, nota: `${senzaAlt} immagini su ${immagini.length} senza descrizione.` },
    lingue: TURISTICI.includes(settore)
      ? { ok: seVisto(traduttore || $('link[hreflang]').toArray().some((x) => !/^(it|x-default)/i.test($(x).attr("hreflang") ?? "")) || link.some((l) => /(^|\/)(en|de|eng|deu|ger)([/-]|$|\.)|[?&](lang|lingua|l)=(en|de)/i.test(l.href.replace(/^https?:\/\/[^/]+/, "")) || /^(en|de|eng|deu|ger|english|deutsch|inglese|tedesco)$/i.test(l.testo))) }
      : { ok: null },
    bot_ai: bloccate.length ? { ok: false, nota: `Il file robots.txt blocca: ${bloccate.join(", ")}.` } : { ok: true },
    dati_strutturati: { ok: conIndirizzo, nota: conIndirizzo ? undefined : rotti ? "I dati ci sono ma contengono errori: non si leggono." : tipi.length ? `Trovato «${tipi[0]}», ma senza indirizzo.` : undefined },
    testo: { ok: parole >= 150, nota: soloJs ? "Il testo compare solo con JavaScript: senza, la pagina è quasi vuota." : `${parole} parole nella pagina iniziale.` },
    contatti: { ok: seVisto(!manca), nota: manca && !soloJs ? `Non trovato: ${manca}.` : undefined },
    profili: { ok: seVisto(ha(/facebook\.com|instagram\.com|tripadvisor\.|linkedin\.com|youtube\.com|tiktok\.com|goo\.gl\/maps|maps\.app\.goo\.gl|google\.[a-z.]+\/maps|maps\.google|g\.page/i) || nodi.some((n) => n.sameAs)) },
    chi_siamo: { ok: seVisto(parla(/chi[\s_-]*(siamo|sono)|about|\bstoria\b|azienda|\bstudio\b|\bteam\b|\bstaff\b|struttura|presentazione|(über|ueber)[\s_-]*uns|filosofia|la nostra|il nostro|la[\s_-]*cantina/i)) },
    domande: { ok: seVisto(domande.length >= 2 || nodi.some((n) => /FAQPage|QAPage/.test(String(n["@type"]))) || parla(/\bfaq\b|domande[\s_-]*(frequenti|e[\s_-]*risposte)/i)) },
    orari: settore === "Alloggi" ? { ok: null } : { ok: seVisto(nodi.some((n) => n.openingHours || n.openingHoursSpecification) || quando.test(testo)) },
    sezioni: { ok: seVisto($("h2,h3").toArray().filter((x) => scritto(x)).length >= 3) },
    telefono: { ok: seVisto(ha(/^\s*(tel|callto|whatsapp):|wa\.me|(api|web)\.whatsapp/i)) },
  };
}

/** Prova di Google su un telefono simulato. Sotto 50 su 100 Lighthouse la giudica scarsa. */
export async function velocita(url: string, chiave: string): Promise<Esiti[string]> {
  const r = await fetch("https://www.googleapis.com/pagespeedonline/v5/runPagespeed?" + new URLSearchParams({ url, key: chiave, strategy: "mobile", category: "performance", locale: "it" }), { signal: AbortSignal.timeout(60_000) });
  const j = await r.json(), quota = j.lighthouseResult?.categories?.performance?.score;
  if (typeof quota !== "number") throw new Error(`PageSpeed ${r.status}: ${j.error?.message ?? "nessun voto"}`);
  const punti = Math.round(quota * 100), attesa = j.lighthouseResult.audits?.["largest-contentful-paint"]?.displayValue;
  return { ok: punti >= 50, nota: `${punti} su 100 nella prova di Google${attesa ? `: il contenuto principale appare dopo ${attesa}` : ""}.` };
}

function decodeURI_(x: string) {
  try {
    return decodeURIComponent(x);
  } catch {
    return x;
  }
}
