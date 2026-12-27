// I controlli e i loro testi: li usano l'analisi, l'app, il report e la mail.
export type Area = "seo" | "geo" | "aeo";
/** ok null = non verificabile o non adatto a questa attività: non conta nel voto. */
export type Esiti = Record<string, { ok: boolean | null; nota?: string }>;
/** 3 = essenziale, 0 = consiglio che non entra nel voto. Le fonti dei pesi sono nel README. */
type Peso = 0 | 1 | 2 | 3;
export interface Controllo {
  id: string;
  area: Area;
  peso: Peso;
  titolo: string;
  problema: string;
  perche: string;
  rimedio: string;
}

export const AREE: Record<Area, { nome: string; spiegazione: string }> = {
  seo: { nome: "SEO", spiegazione: "farsi trovare su Google" },
  geo: { nome: "GEO", spiegazione: "farsi capire e citare dalle AI" },
  aeo: { nome: "AEO", spiegazione: "rispondere alle domande dei clienti" },
};

const c = (area: Area, peso: Peso, id: string, titolo: string, problema: string, perche: string, rimedio: string): Controllo => ({ id, area, peso, titolo, problema, perche, rimedio });

export const CONTROLLI: Controllo[] = [
  c("seo", 3, "indicizzabile", "Pagina visibile a Google", "La pagina iniziale è nascosta a Google", "Chi vi cerca su Google non può trovare il sito.", "Togliere il blocco dalla pagina o dal file robots.txt."),
  c("seo", 3, "titolo", "Titolo della pagina", "Il titolo della pagina manca o dice troppo poco", "È la riga che si legge su Google: se è vuota o generica, chi cerca non capisce che cosa offrite.", "Scrivere un titolo con nome, attività e città: «{nome}, {categoria} a {comune}»."),
  c("seo", 3, "localita", "Città nel titolo o nella descrizione", "Titolo e descrizione non dicono dove siete", "Se la città non c'è, Google fatica a capire che siete la risposta a chi cerca «{categoria} {comune}».", "Aggiungere «{comune}» nel titolo, nella descrizione e nel titolo principale della pagina."),
  c("seo", 2, "mobile", "Adatto al telefono", "La pagina non è impostata per il telefono", "Dal telefono testi e pulsanti appaiono piccoli e scomodi.", "Rendere il sito adatto agli schermi piccoli."),
  c("seo", 2, "velocita", "Velocità da telefono", "Da telefono la pagina è lenta", "Chi aspetta troppo torna indietro, e Google tiene conto della velocità.", "Alleggerire le immagini e togliere programmi e riquadri che non servono."),
  c("seo", 1, "descrizione", "Descrizione per Google", "Manca una buona descrizione da mostrare su Google", "Google può mostrarla sotto il titolo: è il posto dove dire perché scegliere voi.", "Scrivere due righe che dicano che cosa offrite, dove e perché scegliervi."),
  c("seo", 1, "h1", "Titolo principale in pagina", "Nella pagina manca un titolo principale", "Aiuta Google e chi legge a capire subito di che cosa si parla.", "Mettere in cima alla pagina un titolo vero (H1) con attività e città."),
  c("seo", 2, "https", "Connessione sicura", "Il sito non usa la connessione sicura", "Il browser avvisa i visitatori che il sito non è sicuro.", "Attivare il certificato SSL, spesso gratuito con l'hosting."),
  c("seo", 0, "sitemap", "Mappa del sito (facoltativa)", "Manca la mappa del sito per i motori di ricerca", "Per un sito piccolo non è indispensabile, ma aiuta Google a trovare tutte le pagine.", "Pubblicare una sitemap e indicarla nel file robots.txt."),
  c("seo", 1, "immagini", "Descrizione delle immagini", "Molte immagini non hanno una descrizione", "Google non sa che cosa mostrano, e chi usa un lettore di schermo nemmeno.", "Aggiungere un breve testo alternativo alle foto importanti."),
  c("seo", 1, "lingue", "Altre lingue", "Non risultano versioni in altre lingue", "Sul Garda molti clienti cercano in tedesco o in inglese.", "Tradurre almeno le pagine principali in inglese e tedesco."),
  c("geo", 3, "bot_ai", "Aperto alle ricerche delle AI", "Il sito blocca le AI che cercano sul web", "Se non possono leggerlo, è difficile che lo citino nelle risposte.", "Permettere nel file robots.txt i programmi di ricerca delle AI."),
  c("geo", 1, "dati_strutturati", "Dati strutturati", "Mancano i dati strutturati dell'attività", "Non sono obbligatori, ma aiutano Google a leggere con certezza nome, indirizzo e orari.", "Aggiungere i dati LocalBusiness di schema.org con nome, indirizzo, telefono e orari."),
  c("geo", 3, "testo", "Testo leggibile", "C'è poco testo da leggere", "Le AI riportano quello che riescono a leggere: qui trovano poche parole.", "Aggiungere un testo chiaro su che cosa offrite, per chi e dove, visibile anche senza JavaScript."),
  c("geo", 3, "contatti", "Indirizzo e telefono in pagina", "Indirizzo o telefono non sono scritti nella pagina iniziale", "Servono a motori di ricerca e AI per collegare il sito alla vostra attività.", "Scriverli come testo, per esempio in fondo a ogni pagina."),
  c("geo", 1, "profili", "Collegamenti ai profili", "Il sito non porta ai vostri profili", "Aiutano a collegare il sito alla scheda Google e ai social della stessa attività.", "Aggiungere i link alla scheda Google e ai social."),
  c("geo", 1, "chi_siamo", "Chi siamo", "Non c'è una parte che racconti chi siete", "Dice a chi non vi conosce chi c'è dietro l'attività e che esperienza ha.", "Creare una pagina «Chi siamo» con storia, persone e foto vere."),
  c("aeo", 1, "domande", "Domande frequenti", "Non abbiamo trovato risposte alle domande più comuni", "Chi sta scegliendo vuole sapere subito prezzi, parcheggio e prenotazioni, senza telefonare.", "Aggiungere cinque domande frequenti con risposte brevi: prezzi, orari, parcheggio, prenotazioni."),
  c("aeo", 3, "orari", "Orari di apertura", "Gli orari non sono scritti nella pagina iniziale", "«È aperto adesso?» è una delle prime domande su un'attività locale.", "Scrivere gli orari come testo, non dentro un'immagine."),
  c("aeo", 2, "sezioni", "Pagina divisa in sezioni", "La pagina non è divisa in sezioni con un titolo", "I titoli aiutano a trovare la risposta giusta dentro la pagina.", "Dividere il testo con sottotitoli chiari."),
  c("aeo", 2, "telefono", "Telefono da toccare", "Il numero non si può toccare per chiamare", "Dal telefono, chi vuole chiamare deve copiare il numero.", "Collegare il numero in modo che un tocco faccia partire la chiamata."),
];

/** Voto da 0 a 10: quota dei controlli superati, pesata per importanza. Senza un controllo essenziale non supera 7. */
export function voto(esiti: Esiti, area: Area) {
  let presi = 0, totale = 0;
  for (const { id, peso } of CONTROLLI.filter((x) => x.area === area)) {
    const ok = esiti[id]?.ok;
    if (ok != null) totale += peso;
    if (ok) presi += peso;
  }
  const quota = totale ? Math.round((presi / totale) * 10) : 0;
  // Una pagina nascosta a Google non compare né nei risultati né nelle sue risposte AI: il resto conta poco.
  if (area !== "aeo" && esiti.indicizzabile?.ok === false) return Math.min(quota, 2);
  return CONTROLLI.some((x) => x.area === area && x.peso === 3 && esiti[x.id]?.ok === false) ? Math.min(quota, 7) : quota;
}

export const riempi = (testo: string, a: { nome: string; comune: string; categoria: string | null }) => testo.replace("{comune}", a.comune).replace("{categoria}", a.categoria ?? "attività").replace("{nome}", () => a.nome);

/** I tre problemi da raccontare: il più pesante di ogni area, poi i più pesanti rimasti. */
export function problemi(esiti: Esiti) {
  const falliti = CONTROLLI.filter((x) => esiti[x.id]?.ok === false).sort((a, b) => b.peso - a.peso);
  const primi = (["seo", "geo", "aeo"] as Area[]).flatMap((area) => falliti.find((x) => x.area === area && x.peso) ?? []);
  return [...primi, ...falliti.filter((x) => !primi.includes(x))].slice(0, 3);
}
