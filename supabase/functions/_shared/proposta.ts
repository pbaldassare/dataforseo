// Che cosa proporre a ogni attività, secondo com'è messa: lo usano la scheda, il report, la mail e WhatsApp.
import { riempi, type Esiti } from "./controlli.ts";

/** A che punto è il contatto. «no» ferma ogni invio. */
export const CONTATTO = { da_contattare: "Da contattare", contattata: "Contattata", interessata: "Interessata", cliente: "Cliente", no: "Non ricontattare" };
export type StatoContatto = keyof typeof CONTATTO;

export interface Soggetto {
  nome: string;
  comune: string;
  categoria: string | null;
  sito: string | null;
  stato_sito: string | null;
  catena: boolean;
  controlli: Esiti | null;
}
/** Quante attività della stessa categoria e dello stesso comune hanno un sito. */
export interface Vicini {
  totale: number;
  con_sito: number;
}
export interface Punto {
  titolo: string;
  testo: string;
}

/** Problemi che il titolare può vedere da sé. Gli altri motivi (blocco dei robot, sito di altri) non provano un guasto. */
const GUASTI: Record<string, Punto> = {
  "Non risponde": { titolo: "Il sito non si apre", testo: "Controllare che dominio e hosting siano attivi, poi rimettere le pagine online." },
  "Pagina non trovata": { titolo: "L'indirizzo porta a una pagina che non esiste", testo: "Rimettere online la pagina iniziale e correggere l'indirizzo su mappe e social." },
  "In costruzione o in vendita": { titolo: "Il sito risulta in costruzione, o l'indirizzo in vendita", testo: "Pubblicare almeno una pagina con che cosa offrite, orari e contatti." },
  "Pagina iniziale vuota": { titolo: "La pagina iniziale risulta vuota", testo: "Pubblicare almeno che cosa offrite, orari e contatti." },
  "Contiene pubblicità di casinò": { titolo: "Nel sito compare pubblicità di casinò", testo: "Di solito vuol dire che qualcuno è entrato nel sito: va ripulito, aggiornato e protetto con nuove password." },
  "Certificato di sicurezza non valido": { titolo: "Il browser avvisa che il sito non è sicuro", testo: "Rinnovare il certificato, spesso gratuito con l'hosting." },
};

export type Gruppo = "senza" | "guasto" | "analizzato";
/** null = niente da proporre: catena, sito mai letto o non verificabile. */
export function gruppo(a: Soggetto): Gruppo | null {
  if (a.catena) return null;
  if (!a.sito) return "senza";
  if (Object.hasOwn(GUASTI, a.stato_sito ?? "")) return "guasto";
  return a.controlli ? "analizzato" : null;
}

/** Senza sito, o col sito guasto, il PDF lo crea l'app. Per un sito analizzato serve il report preparato a mano. */
export const automatico = (a: Soggetto) => gruppo(a) === "senza" || gruppo(a) === "guasto";

/** Per un sito analizzato quello che c'è da dire sta nel report preparato, non qui. */
export function punti(a: Soggetto): Punto[] {
  switch (gruppo(a)) {
    case "guasto":
      return [GUASTI[a.stato_sito!], { titolo: "Chi vi cerca arriva lì", testo: "Sulle mappe il vostro sito è ancora quello: chi tocca il collegamento si trova davanti a questo problema." }];
    case "senza":
      return [
        { titolo: "Di voi parlano solo gli altri", testo: "Orari, foto e prezzi stanno su mappe e portali. Con un sito vostro le informazioni giuste le scrivete voi." },
        { titolo: "Chi non vi conosce ha meno modi di scoprirvi", testo: riempi("Una pagina che dice che cosa fate e dove può comparire anche a chi cerca «{categoria} {comune}», senza sapere il vostro nome.", a) },
        { titolo: "Per ogni domanda serve una telefonata", testo: "Servizi, prezzi e prenotazioni online rispondono anche quando siete chiusi, e in altre lingue ai turisti." },
      ];
    default:
      return [];
  }
}

/** Il confronto si racconta solo quando i numeri bastano e il sito ce l'ha almeno la metà. */
export const confronto = (a: Soggetto, v: Vicini) =>
  gruppo(a) === "senza" && a.categoria && v.totale >= 5 && v.con_sito * 2 >= v.totale ? `Tra le ${v.totale} attività «${a.categoria}» che abbiamo trovato a ${a.comune}, ${v.con_sito} hanno un sito.` : null;

export const oggetto = (a: Soggetto) => (gruppo(a) === "senza" ? `${a.nome}: la vostra presenza online` : `L'analisi del sito di ${a.nome}`);

/** La riga che apre report, mail e WhatsApp. */
export const apertura = (a: Soggetto) =>
  ({
    senza: "Sulle mappe non risulta un vostro sito. Se ce l'avete già, ditemelo e lo guardo.",
    guasto: `Il sito ${a.sito} ha un problema. Se intanto ne avete uno nuovo, ditemelo e lo guardo.`,
    analizzato: `Il sito ${a.sito} visto come lo vedono Google e gli assistenti AI.`,
  })[gruppo(a) ?? "analizzato"];

interface Firma {
  nome: string;
  presentazione: string;
  link: string;
}

/** Da dire di persona o al telefono: chiede il permesso, non vende. */
export function copione(m: Firma, a: Soggetto) {
  const [primo] = punti(a);
  const gancio = {
    senza: "Ho visto che sulle mappe non risulta un vostro sito.",
    guasto: `Ho provato ad aprire ${a.sito} e c'è un problema: ${primo && primo.titolo.charAt(0).toLowerCase() + primo.titolo.slice(1)}.`,
    analizzato: `Ho guardato il vostro sito, ${a.sito}.`,
  }[gruppo(a) ?? "analizzato"];
  return `Buongiorno, sono ${m.nome || "…"}. ${m.presentazione} ${gancio} Ho preparato un'analisi gratuita: posso mandarvela per email o su WhatsApp?`.replace(/\s+/g, " ");
}

export const componiWhatsapp = (m: Firma, a: Soggetto) =>
  [
    `Buongiorno, sono ${m.nome}. ${m.presentazione}`,
    `Ecco l'analisi per ${a.nome} che avete accettato di ricevere. ${apertura(a)}`,
    punti(a).map((p, i) => `${i + 1}. ${p.titolo}`).join("\n"),
    `Nel PDF trovate che cosa fare.${m.link ? ` Se volete ne parliamo: ${m.link}` : ""}`,
    "Se non volete altri messaggi, rispondete «basta».",
  ].filter(Boolean).join("\n\n");
