// Analizza i siti di tutte le attività e salva i voti: node scripts/analizza.ts [--salva]
// Le pagine lette restano in dati/pagine per un giorno, così si può ripetere senza riscaricare.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dominioProprio, estraneo, leggi, recapiti, valuta } from "../supabase/functions/_shared/analisi.ts";
import { voto } from "../supabase/functions/_shared/controlli.ts";

// Con i 4 thread predefiniti le ricerche DNS si mettono in coda. Il numero si legge solo all'avvio, quindi lo script si rilancia.
if (!process.env.UV_THREADPOOL_SIZE)
  process.exit(spawnSync(process.execPath, process.argv.slice(1), { stdio: "inherit", env: { ...process.env, UV_THREADPOOL_SIZE: "64" } }).status ?? 1);

const INSIEME = 40;
const env = readFileSync(".env.local", "utf8");
const ref = env.match(/https:\/\/(\w+)\.supabase\.co/)![1];
const token = env.match(/^SUPABASE_ACCESS_TOKEN=(\S+)/m)?.[1];
if (!token) throw new Error("Manca SUPABASE_ACCESS_TOKEN in .env.local: vedi README, Installazione.");
mkdirSync("dati/pagine", { recursive: true });

/** I dati viaggiano in base64: nessun testo preso dai siti può diventare un comando SQL. */
async function sql(query: string, dati: unknown = null) {
  const risposta = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: query.replace(":dati", `convert_from(decode('${Buffer.from(JSON.stringify(dati)).toString("base64")}', 'base64'), 'utf8')::jsonb`) }),
  });
  if (!risposta.ok) throw new Error(`Supabase ${risposta.status}: ${await risposta.text()}`);
  return risposta.json();
}

// Senza sito ma con un'email sul proprio dominio: il sito di solito è lì. Si aggiunge solo se si legge ed è davvero il suo.
const catene = new Set(readFileSync("scripts/catene.txt", "utf8").split(/\s+/));
const attivita = (await sql("select id, nome, sito, email, settore, telefono, cellulare from dataforseo.attivita where not catena") as { id: string; nome: string; sito: string | null; email: string | null; settore: string; telefono: string | null; cellulare: string | null }[])
  .map((a) => ({ ...a, sito: a.sito ?? dominioProprio(a.email), ricavato: !a.sito }))
  .filter((a): a is typeof a & { sito: string } => Boolean(a.sito) && !(a.ricavato && catene.has(a.sito!)));
const siti = [...new Set(attivita.map((a) => a.sito))];
const letti = new Map<string, Awaited<ReturnType<typeof leggi>>>();
let prossimo = 0;
await Promise.all(Array.from({ length: INSIEME }, async () => {
  while (prossimo < siti.length) {
    const sito = siti[prossimo++];
    const file = `dati/pagine/${sito.replace(/\W/g, "_")}.json`;
    if (Date.now() - (statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0) < 864e5) letti.set(sito, JSON.parse(readFileSync(file, "utf8")));
    else {
      const esito = await leggi(sito).catch(() => ({ motivo: "Non risponde" }));
      letti.set(sito, esito);
      writeFileSync(file, JSON.stringify(esito));
    }
    if (letti.size % 200 === 0) console.log(`letti ${letti.size} di ${siti.length}`);
  }
}));

const stati: { id: string; sito: string; stato_sito: string; email_sito: string | null; cellulare_sito: string | null }[] = [];
const analisi = attivita.flatMap((a) => {
  const p = letti.get(a.sito)!;
  const motivo = "motivo" in p ? p.motivo : estraneo(p, a, a.ricavato);
  if (motivo && a.ricavato) return [];
  // Da un sito che non è suo non si prendono recapiti.
  const { email, cellulare } = motivo || "motivo" in p ? { email: null, cellulare: null } : recapiti(p);
  stati.push({ id: a.id, sito: a.sito, stato_sito: motivo ?? "Analizzato", email_sito: email, cellulare_sito: cellulare });
  if (motivo || "motivo" in p) return [];
  // shortcut: qui la velocità non si misura (mezzo minuto a sito); si aggiunge rileggendo il singolo sito dall'app.
  const controlli = valuta(p, a.settore);
  return [{ attivita_id: a.id, seo: voto(controlli, "seo"), geo: voto(controlli, "geo"), aeo: voto(controlli, "aeo"), controlli }];
});
console.table(Object.fromEntries(Object.entries(Object.groupBy(stati, (s) => s.stato_sito)).map(([k, v]) => [k, v!.length])));
const ricavati = attivita.filter((a) => a.ricavato && stati.some((s) => s.id === a.id));
console.log(`siti ricavati dall'email ${ricavati.length}: ${ricavati.map((a) => a.sito).join(" ")}`);
console.log(`con email ${stati.filter((s) => s.email_sito).length}, con cellulare ${stati.filter((s) => s.cellulare_sito).length}`);
writeFileSync("dati/analisi.json", JSON.stringify(analisi));
writeFileSync("dati/stati.json", JSON.stringify(stati));

if (process.argv.includes("--salva")) {
  await sql("update dataforseo.attivita a set sito = n.sito, stato_sito = n.stato_sito, email_sito = n.email_sito, cellulare_sito = n.cellulare_sito from jsonb_to_recordset(:dati) as n(id text, sito text, stato_sito text, email_sito text, cellulare_sito text) where a.id = n.id", stati);
  // Chi non ha più un sito proprio perde stato e recapiti presi da lì.
  await sql("update dataforseo.attivita set stato_sito = null, email_sito = null, cellulare_sito = null where (sito is null or catena) and stato_sito is not null");
  // I voti di oggi non valgono più per i siti che oggi risultano illeggibili.
  await sql("delete from dataforseo.analisi n using dataforseo.attivita a where a.id = n.attivita_id and n.giorno = current_date and a.stato_sito is distinct from 'Analizzato'");
  for (let i = 0; i < analisi.length; i += 400) {
    await sql(`insert into dataforseo.analisi (attivita_id, seo, geo, aeo, controlli)
         select * from jsonb_to_recordset(:dati) as n(attivita_id text, seo smallint, geo smallint, aeo smallint, controlli jsonb)
         on conflict (attivita_id, giorno) do update set seo = excluded.seo, geo = excluded.geo, aeo = excluded.aeo, controlli = excluded.controlli`, analisi.slice(i, i + 400));
    console.log(`salvate ${Math.min(i + 400, analisi.length)} analisi`);
  }
}
