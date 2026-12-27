// Banco di prova: un Postgres vero in memoria con schema.sql e servizi esterni finti. Nulla esce dal computer.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import postgres from "postgres";
import { gestisci, OPZIONI } from "../supabase/functions/dataforseo/api.ts";

export const ADMIN = "00000000-0000-4000-8000-000000000001";
export const attivita = (id: string, altro = {}) => ({ id, nome: "Studio Rossi", comune: "Desenzano del Garda", settore: "Salute", categoria: "dentista", indirizzo: "Via Roma 1", telefono: "+390309140000", cellulare: null, email: null, sito: "studiorossi.it", stato_sito: null, catena: false, lat: 45.47, lon: 10.53, affidabilita: 0.9, fonte: "prova", ...altro });

export async function banco(porta: number) {
  const db = await PGlite.create();
  await db.exec("create schema auth; create table auth.users (id uuid);" + readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8"));
  await db.query("insert into dataforseo.amministratori values ($1)", [ADMIN]);
  const server = new PGLiteSocketServer({ db, port: porta, host: "127.0.0.1" });
  await server.start();
  const sql = postgres(`postgres://postgres:postgres@127.0.0.1:${porta}/postgres`, { ...OPZIONI, max: 1 });

  const segreti: Record<string, string | undefined> = { SUPABASE_URL: "https://finto.test" };
  /** Risposte finte per dominio; ogni chiamata finisce in «chiamate». */
  const finti: Record<string, (url: string, r?: RequestInit) => unknown> = {
    "finto.test": (_, r) => ({ id: new Headers(r?.headers).get("Authorization")?.slice(7) }),
  };
  const chiamate: { url: string; corpo: any }[] = [];
  globalThis.fetch = (async (url: string, r?: RequestInit) => {
    const dominio = new URL(url).hostname;
    chiamate.push({ url, corpo: r?.body && JSON.parse(String(r.body)) });
    if (!finti[dominio]) throw new Error("chiamata non prevista a " + dominio);
    const esito = finti[dominio](url, r);
    return esito instanceof Response ? esito : Response.json(esito);
  }) as typeof fetch;

  const chiedi = async (azione: string, dati = {}, utente: string | null = ADMIN) => {
    const r = await gestisci(new Request("https://finto.test", { method: "POST", headers: utente ? { Authorization: `Bearer ${utente}` } : {}, body: JSON.stringify({ azione, ...dati }) }), { sql, env: (n) => segreti[n] });
    return { stato: r.status, ...((await r.json()) as any) };
  };
  return { db, sql, segreti, finti, chiamate, chiedi, chiudi: async () => { await sql.end(); await server.stop(); await db.close(); } };
}
