import type { Attivita } from "./api.ts";
import { normalizza } from "./formato.ts";

type Prova = (a: Attivita) => unknown;

const COSE: [string, string, Prova][] = [
  ["sit[oi](?: web| internet)?", "sito", (a) => a.sito],
  ["e-?mail|mail", "email", (a) => a.email],
  ["cellular[ei]", "cellulare", (a) => a.cellulare],
  ["telefon[oi]", "telefono", (a) => a.telefono || a.cellulare],
  ["consenso", "consenso", (a) => a.consenso],
  ["report", "report inviato", (a) => a.inviata],
  ["vot[oi]|analisi", "voti", (a) => a.seo != null],
];
const COSA = COSE.map(([k]) => k).join("|");
const POSSESSO = new RegExp(`\\b(con|senza|(?:che )?non hanno|(?:che )?hanno)((?:(?:\\s*,|\\s+(?:ed?|ne|o))?\\s+(?:(?:il|un|la) )?(?:${COSA})\\b)+)`, "g");

const CONFRONTI: [string, string, (v: number, n: number) => boolean][] = [
  ["<=|≤|al massimo|massimo", "al massimo", (v, n) => v <= n],
  [">=|≥|almeno", "almeno", (v, n) => v >= n],
  ["<|sotto(?: il)?|meno di|minore di", "sotto", (v, n) => v < n],
  [">|sopra(?: il)?|piu di|maggiore di|oltre(?: il)?", "sopra", (v, n) => v > n],
  ["=|uguale a", "uguale a", (v, n) => v === n],
];
const CONFRONTO = CONFRONTI.map(([k]) => k).join("|");
const VOTO = new RegExp(`\\b(?:vot[oi] )?(seo|geo|aeo)\\s*(${CONFRONTO})\\s*(\\d+)`, "g");
/** Frase ancora a metà mentre si scrive: non deve svuotare l'elenco. */
const A_META = new RegExp(`(?:\\b(?:vot[oi] )?(?:seo|geo|aeo)\\s*(?:${CONFRONTO})|\\b(?:con|senza|(?:che )?(?:non )?hanno))\\s*$`);
const VUOTE = new Set("a ad al alla ai in nel nella di del della dei delle da e ed il lo la i gli le con per su sul che un una".split(" "));

const uguale = (modello: string, testo: string) => new RegExp(`^(?:${modello})$`).test(testo);
/** «ristoranti» e «ristorante», «alberghi» e «albergo» hanno la stessa radice. */
const radice = (parola: string) => parola.replace(/h?[aeiou]+$/, "");

function contiene(parola: string): Prova {
  // «bar» non deve trovare «Barbara».
  const corta = /^[a-z]{1,3}$/.test(parola) && new RegExp(`(?<![a-z0-9])${parola}(?![a-z0-9])`);
  return (a) => {
    const tutto = normalizza([a.nome, a.categoria, a.indirizzo, a.comune, a.sito, a.telefono, a.cellulare, a.email].join(" "));
    if (corta) return corta.test(tutto);
    return tutto.includes(parola) || (parola.length > 4 && (normalizza(a.categoria ?? "").includes(radice(parola)) || normalizza(a.settore).startsWith(radice(parola))));
  };
}

/** Legge una frase come «ristoranti a Sirmione senza sito» e dice che cosa ha capito. Tutte le condizioni devono valere. */
export function interroga(frase: string, comuni: string[]): { capito: string[]; prova: (a: Attivita) => boolean } {
  const capito: string[] = [], prove: Prova[] = [];
  const aggiungi = (nome: string, prova: Prova) => (capito.push(nome), prove.push(prova), " ");

  let resto = normalizza(frase)
    .replace(/\balberg(?:o|hi)\b/g, "hotel") // nelle categorie si chiamano così
    .replace(/["“”«»]([^"“”«»]+)["“”«»]/g, (_, esatta: string) => aggiungi(`«${esatta.trim()}»`, (a) => normalizza([a.nome, a.categoria, a.indirizzo, a.sito, a.email].join(" ")).includes(esatta.trim())))
    .replace(VOTO, (_, area: "seo" | "geo" | "aeo", segno: string, n: string) => {
      const [, nome, confronta] = CONFRONTI.find(([k]) => uguale(k, segno))!;
      return aggiungi(`${area.toUpperCase()} ${nome} ${n}`, (a) => a[area] != null && confronta(a[area], Number(n)));
    })
    .replace(POSSESSO, (_, verbo: string, elenco: string) => {
      const senza = /senza|non/.test(verbo), scritto = senza ? "Senza" : "Con";
      const cose = [...elenco.matchAll(new RegExp(`\\b(?:${COSA})\\b`, "g"))].map(([cosa]) => COSE.find(([k]) => uguale(k, cosa))!);
      const vale = (prova: Prova): Prova => (senza ? (a) => !prova(a) : prova);
      if (/\so\s/.test(elenco)) return aggiungi(`${scritto} ${cose.map(([, nome]) => nome).join(" o ")}`, (a) => cose.some(([, , prova]) => vale(prova)(a)));
      for (const [, nome, prova] of cose) aggiungi(`${scritto} ${nome}`, vale(prova));
      return " ";
    });

  // Basta la prima parola: «Desenzano». Due comuni nella stessa frase si sommano.
  const citati = comuni.filter((c) => {
    const nome = normalizza(c), prima = resto;
    resto = resto.replace(new RegExp(`\\b(?:${nome}|${nome.split(" ")[0]})\\b`, "g"), " ");
    return resto !== prima;
  });
  if (citati.length) aggiungi(citati.join(" o "), (a) => citati.includes(a.comune));

  for (const parola of resto.replace(A_META, "").split(/[\s,;"“”«»]+/)) if (parola && !VUOTE.has(parola)) aggiungi(`«${parola}»`, contiene(parola));
  return { capito, prova: (a) => prove.every((p) => p(a)) };
}
