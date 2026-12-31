import { createClient } from "@supabase/supabase-js";
import type { Area, Esiti } from "../../supabase/functions/_shared/controlli.ts";
import type { Risultato, Tipo, Volume } from "../../supabase/functions/_shared/dataforseo.ts";
import type { Mittente } from "../../supabase/functions/_shared/mail.ts";
import type { StatoContatto, Vicini } from "../../supabase/functions/_shared/proposta.ts";

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY, { auth: { storageKey: "dataforseo" } });

/** Unica porta verso i dati: la funzione «dataforseo». Gli errori arrivano già scritti per chi legge. */
export async function chiama<T = void>(azione: string, dati: object = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke("dataforseo", { body: { azione, ...dati } });
  if (error) {
    const corpo = await error.context?.json?.().catch(() => null);
    throw new Error(corpo?.errore ?? "Connessione non riuscita. Riprova.");
  }
  return data;
}

type Voti = Record<Area, number | null>;
export interface Attivita extends Voti {
  id: string;
  nome: string;
  comune: string;
  settore: string;
  categoria: string | null;
  indirizzo: string | null;
  telefono: string | null;
  cellulare: string | null;
  email: string | null;
  sito: string | null;
  stato_sito: string | null;
  catena: boolean;
  lat: number;
  lon: number;
  consenso: boolean;
  inviata: string | null;
  contatto: StatoContatto;
  /** Giorno in cui risentirla. */
  richiamo: string | null;
}
export interface Visibilita {
  parola: string;
  volume: number | null;
  ricerche: { tipo: Tipo; creata_il: string; totale: number; suoi: Risultato[]; primi: Risultato[] }[];
}
export interface Scheda {
  attivita: Omit<Attivita, "consenso" | "inviata" | "contatto" | "richiamo"> & {
    cellulare_sito: string | null; email_sito: string | null; giorno: string | null; controlli: Esiti | null;
    social_overture: { versione: string | null; profili: { url: string; fonte: "socials" | "websites"; id: string }[] } | null;
  };
  storia: ({ giorno: string } & Record<Area, number>)[];
  contatto: { stato: StatoContatto; note: string; richiamo: string | null };
  vicini: Vicini;
  consensi: { id: number; email: string | null; cellulare: string | null; come: string; dato_il: string; revocato_il: string | null }[];
  invii: { giorno: string; oggetto: string; email: string }[];
  /** Giorni dei report preparati a mano, dal più recente. */
  report: string[];
  visibilita: Visibilita;
  impostazioni: Mittente;
}
export interface Ricerche {
  codaGemini: { parola: string; creata_il: string }[];
  collegato: boolean;
  speso: number;
  limite: number;
  categorie: { comune: string; categoria: string; settore: string; attivita: number }[];
  ultime: { parola: string; tipo: Tipo; creata_il: string; costo: number; risultati: (Risultato | Volume)[] }[];
}
export interface Impostazioni extends Mittente {
  limite_usd: number;
  collegati: { dataforseo: boolean; resend: boolean; pagespeed: boolean };
}
