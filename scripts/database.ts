// Il database visto da questo PC, con il token in .env.local.
import { readFileSync } from "node:fs";

const env = readFileSync(".env.local", "utf8");
export const segreto = (nome: string) => env.match(new RegExp(`^${nome}=[ \\t]*(\\S+)`, "m"))?.[1];
const ref = env.match(/https:\/\/(\w+)\.supabase\.co/)![1];
export const token = segreto("SUPABASE_ACCESS_TOKEN");
export const SENZA_TOKEN = "Manca SUPABASE_ACCESS_TOKEN in .env.local: vedi README, Installazione.";

/** I dati viaggiano in base64: nessun testo preso dai siti può diventare un comando SQL. */
export async function sql(query: string, dati: unknown = null) {
  if (!token) throw new Error(SENZA_TOKEN);
  const risposta = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: query.replace(":dati", `convert_from(decode('${Buffer.from(JSON.stringify(dati)).toString("base64")}', 'base64'), 'utf8')::jsonb`) }),
  });
  if (!risposta.ok) throw new Error(`Supabase ${risposta.status}: ${await risposta.text()}`);
  return risposta.json();
}
