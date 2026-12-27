import postgres from "postgres";
import { gestisci, OPZIONI } from "./api.ts";

// Tra funzione e database c'è rete pubblica: il collegamento va cifrato.
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { ...OPZIONI, ssl: "require", max: 3, idle_timeout: 20, connect_timeout: 10 });
Deno.serve((richiesta) => gestisci(richiesta, { sql, env: (nome) => Deno.env.get(nome) }));
