// Le chiamate a DataForSEO da questo PC, con le chiavi in .env.local.
import { segreto } from "./database.ts";

const login = segreto("DATAFORSEO_LOGIN"), password = segreto("DATAFORSEO_PASSWORD");

if (!login || !password) throw new Error("Mancano DATAFORSEO_LOGIN e DATAFORSEO_PASSWORD nel file .env.local. Si trovano su https://app.dataforseo.com/api-access");

/** Data come la vuole DataForSEO, in UTC. */
const data = (ms: number) => `${new Date(ms).toISOString().slice(0, 19).replace("T", " ")} +00:00`;

export async function chiedi(percorso: string, corpo?: Record<string, unknown>): Promise<{ costo: number; result: any }> {
  const inizio = Date.now();
  const r = await fetch(`https://api.dataforseo.com/v3/${percorso}`, {
    method: corpo ? "POST" : "GET",
    headers: { Authorization: `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`, "Content-Type": "application/json" },
    body: corpo && JSON.stringify([corpo]),
    signal: AbortSignal.timeout(130_000),
  });
  const j = await r.json(), t = j.tasks?.[0];
  // A volte risponde «Ok» senza la ricerca, ma l'ha fatta e addebitata: si ritira con il suo numero, gratis.
  if (!t && j.status_code === 20000 && percorso.includes("/live/")) {
    const { result } = await chiedi(`${percorso.split("/")[0]}/id_list`, { datetime_from: data(inizio - 5000), datetime_to: data(Date.now() + 5000), include_metadata: true });
    const fatta = (result ?? []).find((x: any) => x.url === `v3/${percorso}` && x.metadata?.keyword === corpo?.keyword);
    if (fatta) return chiedi(`${percorso.replace("/live/", "/task_get/")}/${fatta.id}`);
  }
  if (t?.status_code !== 20000) throw new Error(`DataForSEO ${(t ?? j).status_code}: ${(t ?? j).status_message}${t ? "" : ", ma senza risultati"}`);
  return { costo: Number(t.cost ?? 0), result: t.result };
}
