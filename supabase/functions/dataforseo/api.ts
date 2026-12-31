// L'unica porta verso i dati. Per ogni richiesta: chi sei, sei abilitato, poi l'azione.
import type postgres from "postgres";
import { estraneo, leggi, recapiti, valuta, velocita } from "../_shared/analisi.ts";
import { voto } from "../_shared/controlli.ts";
import { abbina, conTesto, type Conosciuta, GEMINI_CODA, leggiRisultati, NOMI, parola, PREZZI, richiesta, type Risultato, type Tipo } from "../_shared/dataforseo.ts";
import { componiMail, mancanti, type Mittente } from "../_shared/mail.ts";
import { automatico, CONTATTO, type Soggetto } from "../_shared/proposta.ts";

/** Date come testo e numeri come numeri; niente comandi preparati, per i collegamenti condivisi. */
export const OPZIONI = {
  prepare: false,
  fetch_types: false,
  onnotice: () => {},
  types: {
    giorno: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
    numero: { to: 1700, from: [1700, 20], serialize: String, parse: Number },
  },
};

type Dati = Record<string, unknown>;
type Sql = postgres.TransactionSql;
interface Ambiente {
  sql: postgres.Sql;
  env: (nome: string) => string | undefined;
}
interface Contesto extends Pick<Ambiente, "env"> {
  dentro: <T>(f: (sql: Sql) => Promise<T>) => Promise<T>;
}

/** Errore da mostrare a chi usa l'app. */
class Rifiuto extends Error {
  stato: number;
  constructor(messaggio: string, stato = 400) {
    super(messaggio);
    this.stato = stato;
  }
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const CELLULARE = /^\+\d{9,15}$/;
const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/i;

function testo(d: Dati, campo: string, massimo = 200) {
  const v = d[campo];
  if (typeof v !== "string" || !v.trim() || v.length > massimo) throw new Rifiuto(`Valore mancante o troppo lungo: ${campo}.`);
  return v.trim();
}

/** Un giorno che non esiste (31 febbraio) cambierebbe data. */
function giornoVero(d: Dati, campo: string) {
  const v = testo(d, campo, 10), g = new Date(v);
  if (Number.isNaN(+g) || g.toISOString().slice(0, 10) !== v) throw new Rifiuto("La data non è valida.");
  return v;
}

/** Login e password API stanno nei segreti della funzione. */
function credenziali({ env }: Contesto) {
  const login = env("DATAFORSEO_LOGIN"), password = env("DATAFORSEO_PASSWORD");
  if (!login || !password) throw new Rifiuto("DataForSEO non è ancora collegato: mancano login e password API.", 409);
  return `Basic ${btoa(`${login}:${password}`)}`;
}

async function dataforseo(c: Contesto, percorso: string, corpo?: Dati) {
  const r = await fetch(`https://api.dataforseo.com/v3/${percorso}`, {
    method: corpo ? "POST" : "GET",
    headers: { Authorization: credenziali(c), "Content-Type": "application/json" },
    body: corpo && JSON.stringify([corpo]),
    signal: AbortSignal.timeout(130_000),
  });
  // Può rispondere «Ok» senza nessuna ricerca dentro: non è un risultato.
  const j = await r.json(), t = j.tasks?.[0] ?? (j.status_code === 20000 ? { status_code: 0, status_message: "risposta vuota", cost: null } : j);
  return { id: t.id as string | undefined, codice: Number(t.status_code), messaggio: String(t.status_message ?? ""), costo: t.cost === null ? null : Number(t.cost ?? 0), result: t.result ?? null };
}

function spiega(codice: number, messaggio: string) {
  if (codice === 50401 || codice === 40107) return "DataForSEO ha esaurito il tempo per la risposta. Nessun risultato salvato. Puoi riprovare più tardi.";
  if (codice === 40104) return "DataForSEO chiede di verificare l'account: controlla la loro mail.";
  if (codice >= 40100 && codice < 40200) return "DataForSEO rifiuta login o password API: controlla i due segreti.";
  if (codice >= 40200 && codice < 40300) return "Il credito DataForSEO è finito: va ricaricato sul loro sito.";
  return `DataForSEO non ha risposto bene: ${messaggio}`;
}

const spesoQuestoMese = async (sql: Sql) => (await sql`select coalesce(sum(costo), 0) as speso from ricerche where creata_il >= date_trunc('month', now())`)[0].speso as number;

const attivitaPer = async (sql: Sql, id: string) => {
  const [a] = await sql`
    select a.*, u.giorno, u.seo, u.geo, u.aeo, u.controlli from attivita a
    left join ultime_analisi u on u.attivita_id = a.id where a.id = ${id}`;
  if (!a) throw new Rifiuto("Attività non trovata.", 404);
  return a;
};

/** Il report preparato a mano, in base64: quello del giorno chiesto o il più recente. */
const preparato = async (sql: Sql, id: string, giorno: string | null = null) =>
  (await sql`select translate(encode(pdf, 'base64'), E'\\n', '') as pdf from report where attivita_id = ${id} and pdf is not null and giorno = coalesce(${giorno}::date, giorno) order by giorno desc limit 1`)[0]?.pdf as string | undefined;

const azioni: Record<string, (d: Dati, c: Contesto) => Promise<unknown>> = {
  elenco: (_, { dentro }) =>
    dentro((sql) => sql`
      select a.id, a.nome, a.comune, a.settore, a.categoria, a.indirizzo, a.telefono, coalesce(a.cellulare, a.cellulare_sito) as cellulare, coalesce(a.email_sito, a.email) as email, a.sito, a.stato_sito, a.catena, a.lat, a.lon, u.seo, u.geo, u.aeo,
        exists (select from consensi c where c.attivita_id = a.id and c.revocato_il is null) as consenso,
        (select max(i.giorno) from invii i join consensi c on c.id = i.consenso_id where c.attivita_id = a.id) as inviata,
        coalesce(k.stato, 'da_contattare') as contatto, k.richiamo
      from attivita a left join ultime_analisi u on u.attivita_id = a.id left join contatti k on k.attivita_id = a.id order by a.nome`),

  scheda: (d, { dentro }) =>
    dentro(async (sql) => {
      const attivita = await attivitaPer(sql, testo(d, "id"));
      const chiave = attivita.categoria ? parola(attivita.categoria, attivita.comune) : "";
      const ultime = await sql`select distinct on (tipo) tipo, creata_il, risultati from ricerche where parola = ${chiave} and risultati is not null order by tipo, creata_il desc`;
      const [volumi] = await sql`select v->'volume' as volume from ricerche, jsonb_array_elements(risultati) v where tipo = 'volumi' and v->>'parola' = ${chiave} order by creata_il desc limit 1`;
      return {
        attivita,
        storia: await sql`select giorno, seo, geo, aeo from analisi where attivita_id = ${attivita.id} order by giorno`,
        contatto: (await sql`select stato, note, richiamo from contatti where attivita_id = ${attivita.id}`)[0] ?? { stato: "da_contattare", note: "", richiamo: null },
        vicini: (await sql`select count(*)::int as totale, count(sito)::int as con_sito from attivita where comune = ${attivita.comune} and categoria = ${attivita.categoria} and not catena`)[0],
        consensi: await sql`select id, email, cellulare, come, dato_il, revocato_il from consensi where attivita_id = ${attivita.id} order by id desc`,
        invii: await sql`select i.giorno, i.oggetto, c.email from invii i join consensi c on c.id = i.consenso_id where c.attivita_id = ${attivita.id} order by i.giorno desc`,
        report: (await sql`select giorno from report where attivita_id = ${attivita.id} and pdf is not null order by giorno desc`).map((r) => r.giorno),
        visibilita: {
          parola: chiave,
          volume: volumi?.volume ?? null,
          ricerche: ultime.map(({ tipo, creata_il, risultati }) => ({
            tipo,
            creata_il,
            totale: (risultati as Risultato[]).filter((r) => !r.ai && (!r.evidenza || r.evidenza === "nome")).length,
            suoi: (risultati as Risultato[]).filter((r) => r.attivita === attivita.id),
            primi: (risultati as Risultato[]).filter((r) => !r.ai && !r.evidenza).slice(0, 3),
          })),
        },
        impostazioni: (await sql`select nome, telefono, presentazione, email, mittente, link from impostazioni`)[0],
      };
    }),

  report: (d, { dentro }) =>
    dentro(async (sql) => {
      const pdf = await preparato(sql, testo(d, "id"), giornoVero(d, "giorno"));
      if (!pdf) throw new Rifiuto("Report non trovato.", 404);
      return { pdf };
    }),

  async analizza(d, { dentro, env }) {
    const id = testo(d, "id");
    const a = await dentro((sql) => attivitaPer(sql, id));
    if (!a.sito || a.catena) throw new Rifiuto("Questa attività non ha un sito proprio da analizzare.");
    const pagina = await leggi(a.sito);
    const motivo = "motivo" in pagina ? pagina.motivo : estraneo(pagina, a as unknown as Conosciuta);
    const { email, cellulare } = motivo || "motivo" in pagina ? { email: null, cellulare: null } : recapiti(pagina);
    const chiave = env("DATAFORSEO_PAGESPEED_KEY");
    // Se Google non risponde i voti si danno lo stesso, senza la velocità.
    const veloce = chiave && !motivo && !("motivo" in pagina) ? await velocita(pagina.url, chiave).catch((e) => (console.error(String(e).replaceAll(chiave, "…")), null)) : undefined;
    return dentro(async (sql) => {
      await sql`update attivita set stato_sito = ${motivo ?? "Analizzato"}, email_sito = ${email}, cellulare_sito = ${cellulare} where id = ${id}`;
      if (motivo || "motivo" in pagina) return { motivo };
      const controlli = { ...valuta(pagina, a.settore), ...(veloce && { velocita: veloce }) }, [seo, geo, aeo] = (["seo", "geo", "aeo"] as const).map((x) => voto(controlli, x));
      await sql`insert into analisi (attivita_id, seo, geo, aeo, controlli) values (${id}, ${seo}, ${geo}, ${aeo}, ${sql.json(controlli)})
        on conflict (attivita_id, giorno) do update set seo = excluded.seo, geo = excluded.geo, aeo = excluded.aeo, controlli = excluded.controlli`;
      return { motivo: null, senzaVelocita: veloce === null };
    });
  },

  ricerche: (_, { dentro, env }) =>
    dentro(async (sql) => ({
      collegato: Boolean(env("DATAFORSEO_LOGIN") && env("DATAFORSEO_PASSWORD")),
      speso: await spesoQuestoMese(sql),
      limite: (await sql`select limite_usd from impostazioni`)[0].limite_usd,
      codaGemini: await sql`select parola, creata_il from ricerche where gemini_task is not null and risultati is null and creata_il > now() - interval '30 days'`,
      categorie: await sql`select comune, categoria, min(settore) as settore, count(*)::int as attivita from attivita where categoria is not null group by 1, 2 order by 4 desc, 2`,
      ultime: await sql`select distinct on (parola, tipo) parola, tipo, creata_il, costo, risultati from ricerche where risultati is not null order by parola, tipo, creata_il desc`,
    })),

  async credito(_, c) {
    const r = await dataforseo(c, "appendix/user_data");
    if (r.codice !== 20000) throw new Rifiuto(spiega(r.codice, r.messaggio), 502);
    return { credito: r.result?.[0]?.money?.balance ?? null };
  },

  async cerca(d, c) {
    const tipo = testo(d, "tipo") as Tipo, comune = testo(d, "comune");
    if (!Object.hasOwn(PREZZI, tipo)) throw new Rifiuto("Tipo di ricerca sconosciuto.");
    credenziali(c);
    const ritira = tipo === "gemini" && d.modalita === "ritira";
    const coda = tipo === "gemini" && d.modalita === "coda";
    if (d.modalita != null && !ritira && !coda) throw new Rifiuto("Modalità di ricerca sconosciuta.");
    const previsto = coda ? GEMINI_CODA : PREZZI[tipo];
    const { parole, centro, nuova, task } = await c.dentro(async (sql) => {
      const categorie = await sql`select categoria from attivita where categoria is not null and comune = ${comune} group by 1 order by count(*) desc`;
      const parole = categorie.filter((x) => tipo === "volumi" || x.categoria === d.categoria).map((x) => parola(x.categoria, comune));
      if (!parole.length) throw new Rifiuto("Comune o categoria sconosciuti.");
      const [centro] = await sql<{ lat: number; lon: number }[]>`select avg(lat) as lat, avg(lon) as lon from attivita where comune = ${comune}`;
      const chiave = tipo === "volumi" ? parola("tutte", comune) : parole[0];
      // Riga bloccata: due ricerche insieme fanno i conti una dopo l'altra.
      const [{ limite_usd }] = await sql`select limite_usd from impostazioni for update`;
      if (tipo === "gemini") {
        const [inCoda] = await sql`select id, gemini_task from ricerche where parola = ${chiave} and tipo = 'gemini'
          and gemini_task is not null and risultati is null and creata_il > now() - interval '30 days' order by creata_il desc limit 1`;
        if (ritira) {
          if (!inCoda) throw new Rifiuto("Non ci sono risultati da ritirare. Aggiorna la pagina.", 409);
          return { parole, centro, nuova: inCoda.id as number, task: inCoda.gemini_task as string };
        }
        if (inCoda) throw new Rifiuto("Gemini è già in coda. Controlla il risultato senza pagare di nuovo.", 409);
      }
      if ((await sql`select from ricerche where parola = ${chiave} and tipo = ${tipo} and risultati is not null and creata_il > now() - interval '7 days'`).length) return { parole, centro, nuova: null };
      if (conTesto(tipo) && (await sql`select from ricerche where parola = ${chiave} and tipo = ${tipo} and risultati is null and costo > 0 and creata_il > now() - interval '150 seconds'`).length)
        throw new Rifiuto("Ricerca già avviata. Attendi qualche minuto prima di riprovare per evitare un doppio addebito.", 409);
      const speso = await spesoQuestoMese(sql);
      if (speso + previsto > limite_usd) throw new Rifiuto(`Limite del mese raggiunto: spesi ${speso.toFixed(3)} dollari su ${limite_usd}. Puoi alzarlo nelle impostazioni.`, 409);
      return { parole, centro, nuova: (await sql`insert into ricerche (tipo, parola, costo) values (${tipo}, ${chiave}, ${previsto}) returning id`)[0].id as number };
    });
    if (!nuova) return { nuova: false };
    // Se la risposta non arriva o è vuota, la riga resta con il costo previsto: DataForSEO potrebbe averla addebitata.
    const [percorso, corpo] = richiesta(tipo, parole, centro, comune);
    const gemini = "ai_optimization/gemini/llm_scraper";
    // Il ritiro usa solo l'ID salvato sul server. Non può mai avviare un nuovo acquisto.
    const r = ritira ? await dataforseo(c, `${gemini}/task_get/advanced/${task}`)
      : await dataforseo(c, coda ? `${gemini}/task_post` : percorso, corpo);
    if (coda && r.codice === 20100 && r.id) {
      await c.dentro(sql => sql`update ricerche set gemini_task = ${r.id!}::uuid, costo = coalesce(${r.costo}::numeric, costo) where id = ${nuova}`);
      return { nuova: true, inCoda: true, costo: r.costo };
    }
    if (ritira && [40601, 40602].includes(r.codice)) return { nuova: false, inCoda: true };
    if (ritira && r.codice !== 20000) {
      if ([50401, 40107, 40401, 40403].includes(r.codice))
        await c.dentro(sql => sql`update ricerche set gemini_task = null where id = ${nuova} and risultati is null`);
      throw new Rifiuto(spiega(r.codice, r.messaggio), 502);
    }
    const righe = r.codice === 20000 ? leggiRisultati(tipo, r.result) : null;
    const vuota = conTesto(tipo) && righe?.length === 0;
    const risultati = vuota ? null : righe;
    await c.dentro(async (sql) => {
      const letti = risultati && tipo !== "volumi" ? abbina(risultati as Risultato[], await sql<Conosciuta[]>`
        select id, nome, telefono, cellulare, sito, catena, lat, lon, comune, settore, categoria
        from attivita where ${!conTesto(tipo)} or comune = ${comune} order by comune <> ${comune}`,
        comune, d.categoria as string) : risultati;
      await sql`update ricerche set costo = coalesce(${ritira ? null : r.costo}::numeric, costo), risultati = ${letti ? sql.json(letti as never) : null}
        where id = ${nuova} and risultati is null`;
    });
    if (vuota) throw new Rifiuto(`${NOMI[tipo]} non ha restituito testo utilizzabile. Controlla la spesa prima di riprovare.`, 502);
    if (!risultati) throw new Rifiuto(spiega(r.codice, r.messaggio), 502);
    if (ritira) return { nuova: false, ritirata: true };
    return { nuova: true, costo: r.costo, nome: NOMI[tipo] };
  },

  segui: (d, { dentro }) =>
    dentro(async (sql) => {
      const id = testo(d, "id"), stato = testo(d, "stato"), note = d.note ? testo(d, "note", 2000) : "", richiamo = d.richiamo ? giornoVero(d, "richiamo") : null;
      if (!Object.hasOwn(CONTATTO, stato)) throw new Rifiuto("Stato del contatto sconosciuto.");
      await attivitaPer(sql, id);
      await sql`insert into contatti (attivita_id, stato, note, richiamo) values (${id}, ${stato}, ${note}, ${richiamo})
        on conflict (attivita_id) do update set stato = excluded.stato, note = excluded.note, richiamo = excluded.richiamo, aggiornato_il = now()`;
    }),

  consenso: (d, { dentro }) =>
    dentro(async (sql) => {
      const id = testo(d, "id"), email = d.email ? testo(d, "email") : null, come = testo(d, "come", 500), dato = giornoVero(d, "dato_il");
      const cifre = d.cellulare ? testo(d, "cellulare", 30).replace(/[\s./()-]/g, "").replace(/^00/, "+") : null;
      const cellulare = cifre && !cifre.startsWith("+") ? "+39" + cifre : cifre;
      if (!email && !cellulare) throw new Rifiuto("Scrivi l'email, il cellulare o tutti e due.");
      if (email && !EMAIL.test(email)) throw new Rifiuto("L'indirizzo email non è valido.");
      if (cellulare && !CELLULARE.test(cellulare)) throw new Rifiuto("Il numero di cellulare non è valido.");
      if (come.length < 10) throw new Rifiuto("Scrivi come e dove è stato dato il consenso: è la tua prova.");
      if ((await sql`select ${dato}::date > current_date as futura`)[0].futura) throw new Rifiuto("La data del consenso non è valida.");
      await attivitaPer(sql, id);
      if ((await sql`select from consensi where attivita_id = ${id} and revocato_il is null`).length) throw new Rifiuto("C'è già un consenso valido per questa attività.", 409);
      await sql`insert into consensi (attivita_id, email, cellulare, come, dato_il) values (${id}, ${email}, ${cellulare}, ${come}, ${dato})`;
    }),

  revoca: (d, { dentro }) => dentro((sql) => sql`update consensi set revocato_il = current_date where attivita_id = ${testo(d, "id")} and revocato_il is null`.then(() => undefined)),

  async invia(d, { dentro, env }) {
    const id = testo(d, "id");
    const chiave = env("DATAFORSEO_RESEND_KEY");
    // Tutto in una transazione: se la mail non parte, l'invio non resta segnato.
    await dentro(async (sql) => {
      const [c] = await sql`select id, email, dato_il from consensi where attivita_id = ${id} and revocato_il is null and email is not null for update`;
      if (!c) throw new Rifiuto("Manca il consenso: senza, la mail non può partire.", 409);
      if ((await sql`select from contatti where attivita_id = ${id} and stato = 'no'`).length) throw new Rifiuto("Hai segnato di non ricontattare questa attività.", 409);
      const a = (await attivitaPer(sql, id)) as unknown as Soggetto;
      // Il report preparato vince sempre; quello creato dall'app vale solo dove non c'è un sito da analizzare.
      const pronto = await preparato(sql, id);
      if (!pronto && !automatico(a)) throw new Rifiuto("Prima va preparato il report di questa attività.", 409);
      const pdf = pronto ?? testo(d, "pdf", 6_000_000);
      if (!/^JVBERi0[A-Za-z0-9+/]+=*$/.test(pdf)) throw new Rifiuto("Il report allegato non è un PDF.");
      const [m] = await sql<Mittente[]>`select nome, telefono, presentazione, email, mittente, link from impostazioni`;
      if (mancanti(m).length) throw new Rifiuto(`Completa le impostazioni: manca ${mancanti(m).join(", ")}.`, 409);
      if (!chiave) throw new Rifiuto("La posta non è ancora collegata: manca la chiave di Resend.", 409);
      const mail = componiMail(m, a, { dato_il: c.dato_il });
      if (!(await sql`insert into invii (consenso_id, oggetto) values (${c.id}, ${mail.oggetto}) on conflict do nothing returning giorno`).length) throw new Rifiuto("Oggi hai già scritto a questa attività.", 409);
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${chiave}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: `${m.nome.replace(/[<>"\r\n]/g, "")} <${m.mittente}>`, to: [c.email], reply_to: m.email, subject: mail.oggetto, html: mail.html, text: mail.testo, attachments: [{ filename: "analisi.pdf", content: pdf }] }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) throw new Rifiuto(`La mail non è partita: ${(await r.json().catch(() => ({}))).message ?? r.status}`, 502);
    });
  },

  impostazioni: (_, { dentro, env }) =>
    dentro(async (sql) => ({
      ...(await sql`select nome, telefono, presentazione, email, mittente, link, limite_usd from impostazioni`)[0],
      collegati: { dataforseo: Boolean(env("DATAFORSEO_LOGIN") && env("DATAFORSEO_PASSWORD")), resend: Boolean(env("DATAFORSEO_RESEND_KEY")), pagespeed: Boolean(env("DATAFORSEO_PAGESPEED_KEY")) },
    })),

  salva_impostazioni: (d, { dentro }) =>
    dentro(async (sql) => {
      const campo = (k: string) => (d[k] === "" ? "" : testo(d, k, 300));
      const m = { nome: campo("nome"), telefono: campo("telefono"), presentazione: campo("presentazione"), email: campo("email"), mittente: campo("mittente"), link: campo("link"), limite_usd: Number(d.limite_usd) };
      for (const k of ["email", "mittente"] as const) if (m[k] && !EMAIL.test(m[k])) throw new Rifiuto("Uno dei due indirizzi email non è valido.");
      if (m.link && !/^https:\/\/[^\s"<>]+\.[^\s"<>]+$/.test(m.link)) throw new Rifiuto("Il link del pulsante deve iniziare con https://");
      if (!(m.limite_usd >= 0 && m.limite_usd <= 1000)) throw new Rifiuto("Il limite di spesa va da 0 a 1000 dollari.");
      await sql`update impostazioni set ${sql(m)}`;
    }),
};

export async function gestisci(richiesta: Request, { sql, env }: Ambiente): Promise<Response> {
  const rispondi = (corpo: unknown, stato = 200) => new Response(JSON.stringify(corpo ?? {}), { status: stato, headers: { ...CORS, "Content-Type": "application/json" } });
  if (richiesta.method === "OPTIONS") return new Response(null, { headers: CORS });
  // Ruolo che vede solo questo schema: vale per la singola transazione.
  const dentro: Contesto["dentro"] = (f) =>
    sql.begin(async (t) => {
      await t`set local role dataforseo_app`;
      await t`set local search_path = dataforseo`;
      await t`set local timezone = 'Europe/Rome'`;
      return f(t);
    }) as never;
  try {
    const autorizzazione = richiesta.headers.get("Authorization") ?? "";
    if (richiesta.method !== "POST" || !/^Bearer .+/.test(autorizzazione)) throw new Rifiuto("Devi accedere.", 401);
    const utente = await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, { headers: { Authorization: autorizzazione, apikey: richiesta.headers.get("apikey") ?? env("SUPABASE_ANON_KEY") ?? "" }, signal: AbortSignal.timeout(10_000) });
    const { id } = utente.ok ? await utente.json() : { id: null };
    if (!id) throw new Rifiuto("Accesso scaduto: entra di nuovo.", 401);
    if (!(await dentro((t) => t`select from amministratori where utente = ${id}`)).length) throw new Rifiuto("Questo account non è abilitato.", 403);
    const { azione, ...dati } = await richiesta.json().catch(() => ({}));
    if (!Object.hasOwn(azioni, String(azione))) throw new Rifiuto("Azione sconosciuta.", 404);
    return rispondi(await azioni[azione](dati, { dentro, env }));
  } catch (e) {
    if (e instanceof Rifiuto) return rispondi({ errore: e.message }, e.stato);
    console.error(e);
    return rispondi({ errore: "Qualcosa non ha funzionato. Riprova tra poco." }, 500);
  }
}
