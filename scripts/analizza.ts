// Analizza i siti di tutte le attività e salva i voti: node scripts/analizza.ts [--salva]
// Le pagine lette restano in dati/pagine per un giorno, così si può ripetere senza riscaricare.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dominioProprio, estraneo, leggi, recapiti, valuta } from "../supabase/functions/_shared/analisi.ts";
import { voto } from "../supabase/functions/_shared/controlli.ts";

const INSIEME = 40;
const ref = readFileSync(".env.local", "utf8").match(/https:\/\/(\w+)\.supabase\.co/)![1];
mkdirSync("dati/pagine", { recursive: true });

/** I dati viaggiano in base64: nessun testo preso dai siti può diventare un comando SQL. */
function sql(query: string, dati: unknown = null) {
  writeFileSync("dati/query.sql", query.replace(":dati", `convert_from(decode('${Buffer.from(JSON.stringify(dati)).toString("base64")}', 'base64'), 'utf8')::jsonb`));
  return JSON.parse(execFileSync("supabase", ["db", "query", "--linked", "--project-ref", ref, "--agent", "no", "-f", "dati/query.sql", "-o", "json"], { encoding: "utf8", maxBuffer: 1e9, stdio: ["ignore", "pipe", "ignore"] }) || "[]");
}

// Senza sito ma con un'email sul proprio dominio: il sito di solito è lì. Si aggiunge solo se si legge ed è davvero il suo.
const catene = new Set(readFileSync("scripts/catene.txt", "utf8").split(/\s+/));
const attivita = (sql("select id, nome, sito, email, settore, telefono, cellulare from dataforseo.attivita where not catena") as { id: string; nome: string; sito: string | null; email: string | null; settore: string; telefono: string | null; cellulare: string | null }[])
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
  sql("update dataforseo.attivita a set sito = n.sito, stato_sito = n.stato_sito, email_sito = n.email_sito, cellulare_sito = n.cellulare_sito from jsonb_to_recordset(:dati) as n(id text, sito text, stato_sito text, email_sito text, cellulare_sito text) where a.id = n.id", stati);
  // Chi non ha più un sito proprio perde stato e recapiti presi da lì.
  sql("update dataforseo.attivita set stato_sito = null, email_sito = null, cellulare_sito = null where (sito is null or catena) and stato_sito is not null");
  // I voti di oggi non valgono più per i siti che oggi risultano illeggibili.
  sql("delete from dataforseo.analisi n using dataforseo.attivita a where a.id = n.attivita_id and n.giorno = current_date and a.stato_sito is distinct from 'Analizzato'");
  for (let i = 0; i < analisi.length; i += 400) {
    sql(`insert into dataforseo.analisi (attivita_id, seo, geo, aeo, controlli)
         select * from jsonb_to_recordset(:dati) as n(attivita_id text, seo smallint, geo smallint, aeo smallint, controlli jsonb)
         on conflict (attivita_id, giorno) do update set seo = excluded.seo, geo = excluded.geo, aeo = excluded.aeo, controlli = excluded.controlli`, analisi.slice(i, i + 400));
    console.log(`salvate ${Math.min(i + 400, analisi.length)} analisi`);
  }
}
