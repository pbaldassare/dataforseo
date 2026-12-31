import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { valuta } from "../supabase/functions/_shared/analisi.ts";
import { attivita, banco } from "./banco.ts";
import { linkSocial } from "../src/lib/social.ts";

const PDF = "JVBERi0" + "A".repeat(40);
let b: Awaited<ReturnType<typeof banco>>;
const riga = async (q: string) => (await b.db.query<any>(q)).rows[0];

before(async () => {
  b = await banco(54_391);
  await b.db.query("insert into dataforseo.attivita select * from jsonb_populate_recordset(null::dataforseo.attivita, $1)", [
    JSON.stringify([attivita("a"), attivita("b", { nome: "Bar Blu", categoria: "bar", sito: null, telefono: null }), attivita("c", { nome: "Hotel Sole", categoria: "hotel", sito: "sole.it", telefono: null }),
      attivita("s", { nome: "Zeta Rossi", comune: "Sirmione", telefono: null, sito: "zeta.it", email: "mappa@zeta.it", lat: 45.49, lon: 10.61 })]),
  ]);
  const controlli = valuta({ url: "http://studiorossi.it/", html: "<title>Home</title><p>ciao", noindex: false, robots: "", sitemap: false }, "Salute");
  await b.db.query("insert into dataforseo.analisi (attivita_id, seo, geo, aeo, controlli) values ('a', 3, 4, 5, $1)", [JSON.stringify(controlli)]);
});
after(() => b.chiudi());

test("scheda senza sito: link Overture distinti dal consenso e filtrati per dominio", async () => {
  const social = { versione: "2026-12-16.0", profili: [{ id: "b", fonte: "socials", url: "http://www.facebook.com/456" }] };
  await b.db.query("update dataforseo.attivita set social_overture=$1 where id='b'", [JSON.stringify(social)]);
  const scheda = await b.chiedi("scheda", { id: "b" });
  assert.deepEqual(scheda.attivita.social_overture, social);
  assert.equal(scheda.attivita.sito, null);
  assert.deepEqual(scheda.consensi, []);
  assert.deepEqual(linkSocial([
    ...social.profili, { url: "https://www.facebook.com/456" }, { url: "https://facebook.com.altro.test/1" },
    { url: "https://www.linkedin.com/company/12/admin/notifications/all/" }, { url: "javascript:alert(1)" },
    { url: "https://www.instagram.com/barblu/" },
  ]), [
    { nome: "Facebook", url: "https://www.facebook.com/456" },
    { nome: "LinkedIn", url: "https://www.linkedin.com/company/12/" },
    { nome: "Instagram", url: "https://www.instagram.com/barblu/" },
  ]);
});

test("entra solo chi è abilitato", async () => {
  assert.equal((await b.chiedi("elenco", {}, null)).stato, 401);
  b.finti["finto.test"] = () => new Response("{}", { status: 401 });
  assert.equal((await b.chiedi("elenco")).stato, 401);
  b.finti["finto.test"] = (_, r) => ({ id: new Headers(r?.headers).get("Authorization")?.slice(7) });
  assert.equal((await b.chiedi("elenco", {}, "00000000-0000-4000-8000-000000000002")).stato, 403);
  const { stato, ...righe } = await b.chiedi("elenco");
  assert.equal(stato, 200);
  assert.deepEqual(Object.values(righe).map((r: any) => [r.id, r.seo, r.consenso]), [["b", null, false], ["c", null, false], ["a", 3, false], ["s", null, false]]);
  assert.equal((await b.chiedi("constructor")).stato, 404);
});

test("il ruolo della funzione vede solo il suo schema e non cancella", async () => {
  for (const q of ["select * from auth.users", "delete from dataforseo.consensi", "insert into dataforseo.amministratori values (gen_random_uuid())", "update dataforseo.consensi set email = 'x'"])
    await assert.rejects(b.sql.begin(async (t) => { await t`set local role dataforseo_app`; await t.unsafe(q); }), /permission denied/, q);
});

test("ricerche: senza credenziali no, poi una volta sola e mai oltre il limite", async () => {
  const comune = "Desenzano del Garda", dentista = { tipo: "mappa", categoria: "dentista", comune };
  assert.match((await b.chiedi("cerca", dentista)).errore, /non è ancora collegato/);
  Object.assign(b.segreti, { DATAFORSEO_LOGIN: "prova", DATAFORSEO_PASSWORD: "prova" });
  const items = [{ type: "maps_search", rank_group: 1, title: "Altro" }, { type: "maps_search", rank_group: 2, title: "Studio Rossi snc", domain: "www.studiorossi.it", rating: { value: 4.8, votes_count: 12 } }];
  b.finti["api.dataforseo.com"] = () => ({ tasks: [{ status_code: 20000, cost: 0.002, result: [{ items }] }] });
  b.chiamate.length = 0;
  assert.deepEqual(await b.chiedi("cerca", dentista), { stato: 200, nuova: true, costo: 0.002, nome: "Google Maps" });
  assert.equal(b.chiamate.at(-1)!.corpo[0].keyword, "dentista Desenzano del Garda");
  assert.equal((await b.chiedi("cerca", dentista)).nuova, false);
  assert.equal(b.chiamate.filter((x) => x.url.includes("dataforseo.com")).length, 1);
  const { visibilita } = await b.chiedi("scheda", { id: "a" });
  assert.deepEqual([visibilita.ricerche[0].totale, visibilita.ricerche[0].suoi[0].posto, visibilita.ricerche[0].suoi[0].stelle], [2, 2, 4.8]);

  // La stessa categoria in un altro comune è un'altra ricerca, fatta da lì.
  assert.equal((await b.chiedi("cerca", { ...dentista, comune: "Sirmione" })).nuova, true);
  assert.deepEqual([b.chiamate.at(-1)!.corpo[0].keyword, b.chiamate.at(-1)!.corpo[0].location_coordinate], ["dentista Sirmione", "45.49000,10.61000,13z"]);
  assert.equal((await b.chiedi("scheda", { id: "s" })).visibilita.parola, "dentista Sirmione");

  for (const errata of [{ categoria: "x'; drop table attivita" }, { comune: "Verona" }]) assert.match((await b.chiedi("cerca", { ...dentista, ...errata })).errore, /sconosciuti/);
  await b.chiedi("salva_impostazioni", { nome: "", telefono: "", presentazione: "", email: "", mittente: "", link: "", limite_usd: 0.007 });
  const due = await Promise.all(["bar", "hotel"].map((categoria) => b.chiedi("cerca", { tipo: "mappa", categoria, comune })));
  assert.deepEqual(due.map((r) => r.stato).sort(), [200, 409]);
  assert.match(due.find((r) => r.stato === 409)!.errore, /Limite del mese/);
});

test("ricerche: errore spiegato e costo vero; se la risposta non arriva resta il costo previsto", async () => {
  await b.chiedi("salva_impostazioni", { nome: "", telefono: "", presentazione: "", email: "", mittente: "", link: "", limite_usd: 1 });
  b.finti["api.dataforseo.com"] = () => ({ status_code: 40200, status_message: "Payment Required.", tasks: null });
  assert.match((await b.chiedi("cerca", { tipo: "chatgpt", categoria: "bar", comune: "Desenzano del Garda" })).errore, /credito/);
  assert.equal(Number((await riga("select sum(costo) s from dataforseo.ricerche where tipo = 'chatgpt'")).s), 0);
  b.finti["api.dataforseo.com"] = () => { throw new Error("rete giù"); };
  assert.equal((await b.chiedi("cerca", { tipo: "chatgpt", categoria: "bar", comune: "Desenzano del Garda" })).stato, 500);
  assert.equal(Number((await riga("select sum(costo) s from dataforseo.ricerche where tipo = 'chatgpt'")).s), 0.004);
  // «Ok» ma senza risultati: non è una ricerca riuscita, e il costo previsto resta.
  b.finti["api.dataforseo.com"] = () => ({ status_code: 20000, status_message: "Ok.", tasks: [] });
  assert.equal((await b.chiedi("cerca", { tipo: "chatgpt", categoria: "hotel", comune: "Desenzano del Garda" })).stato, 502);
  assert.equal(Number((await riga("select sum(costo) s from dataforseo.ricerche where tipo = 'chatgpt' and risultati is null")).s), 0.008);
});

test("rileggere un sito aggiorna i recapiti; quello del sito vince sulla mappa", async () => {
  b.finti["zeta.it"] = (url) => (url === "https://zeta.it/" ? new Response(`<title>Zeta Rossi</title><p>${"parola ".repeat(60)}<a href="mailto:info@zeta.it">scrivi</a> 333 1234567`, { headers: { "content-type": "text/html" } }) : new Response("", { status: 404 }));
  assert.equal((await b.chiedi("analizza", { id: "s" })).motivo, null);
  const zeta = Object.values(await b.chiedi("elenco")).find((a: any) => a.id === "s") as any;
  assert.deepEqual([zeta.comune, zeta.email, zeta.cellulare], ["Sirmione", "info@zeta.it", "+393331234567"]);

  // Velocità: solo con la chiave; se Google non risponde i voti restano.
  const rileggi = async () => [(await b.chiedi("analizza", { id: "s" })).senzaVelocita, (await b.chiedi("scheda", { id: "s" })).attivita.controlli.velocita];
  assert.deepEqual(await rileggi(), [false, { ok: null }]);
  b.segreti.DATAFORSEO_PAGESPEED_KEY = "prova";
  b.finti["www.googleapis.com"] = () => ({ lighthouseResult: { categories: { performance: { score: 0.43 } }, audits: { "largest-contentful-paint": { displayValue: "7,2 s" } } } });
  assert.deepEqual(await rileggi(), [false, { ok: false, nota: "43 su 100 nella prova di Google: il contenuto principale appare dopo 7,2 s." }]);
  assert.equal(new URL(b.chiamate.findLast((x) => x.url.includes("googleapis"))!.url).searchParams.get("url"), "https://zeta.it/");
  b.finti["www.googleapis.com"] = () => new Response(JSON.stringify({ error: { message: "quota finita" } }), { status: 429 });
  assert.deepEqual(await rileggi(), [true, { ok: null }]);
});

test("report: l'app lo apre ma non lo scrive", async () => {
  await b.db.query("insert into dataforseo.report (attivita_id, giorno, dati, pdf) values ('a', '2026-12-30', '{}', $1), ('b', '2026-12-30', '{}', null)", [Buffer.from("%PDF-1" + "x".repeat(200))]);
  assert.deepEqual((await b.chiedi("scheda", { id: "a" })).report, ["2026-12-30"]);
  assert.deepEqual((await b.chiedi("scheda", { id: "b" })).report, []);
  const { pdf } = await b.chiedi("report", { id: "a", giorno: "2026-12-30" });
  assert.equal(Buffer.from(pdf, "base64").toString(), "%PDF-1" + "x".repeat(200));
  assert.doesNotMatch(pdf, /\s/);
  for (const d of [{ id: "a", giorno: "2026-12-29" }, { id: "b", giorno: "2026-12-30" }]) assert.equal((await b.chiedi("report", d)).stato, 404);
  await assert.rejects(b.sql.begin(async (t) => { await t`set local role dataforseo_app`; await t`update dataforseo.report set pdf = null`; }), /permission denied/);
});

test("mail: parte solo con impostazioni complete e consenso valido, una volta al giorno", async () => {
  let esito = 200;
  b.finti["api.resend.com"] = () => new Response(JSON.stringify({ message: "dominio non verificato" }), { status: esito });
  b.segreti.DATAFORSEO_RESEND_KEY = "prova";
  b.chiamate.length = 0;
  const spedite = () => b.chiamate.filter((x) => x.url.includes("resend")).length;
  const invia = () => b.chiedi("invia", { id: "a", pdf: PDF });

  assert.match((await invia()).errore, /Manca il consenso/);
  const consenso = { id: "a", email: "rossi@studiorossi.it", come: "Modulo firmato in studio", dato_il: "2026-01-10" };
  for (const errato of [{ email: "non-una-mail" }, { come: "sì" }, { dato_il: "2999-01-01" }, { dato_il: "2026-02-31" }, { email: "" }, { cellulare: "12" }]) assert.equal((await b.chiedi("consenso", { ...consenso, ...errato })).stato >= 400, true, JSON.stringify(errato));
  assert.equal((await b.chiedi("consenso", consenso)).stato, 200);
  assert.match((await b.chiedi("consenso", consenso)).errore, /già un consenso/);
  assert.match((await invia()).errore, /Completa le impostazioni/);
  const impostazioni = { nome: "Paolo <x>", telefono: "+39 030 0000000", presentazione: "Faccio il programmatore qui in zona.", email: "io@prova.it", mittente: "report@prova.it", link: "https://prova.it/chiamata", limite_usd: 1 };
  assert.match((await b.chiedi("salva_impostazioni", { ...impostazioni, link: "javascript:alert(1)" })).errore, /https/);
  assert.equal((await b.chiedi("salva_impostazioni", impostazioni)).stato, 200);
  // Sito analizzato ma senza report preparato: quello mandato dall'app non basta.
  await b.chiedi("consenso", { ...consenso, id: "s" });
  assert.match((await b.chiedi("invia", { id: "s", pdf: PDF })).errore, /va preparato il report/);
  assert.equal(spedite(), 0);

  esito = 403;
  assert.match((await invia()).errore, /dominio non verificato/);
  assert.equal((await riga("select count(*)::int n from dataforseo.invii")).n, 0);
  esito = 200;
  assert.equal((await invia()).stato, 200);
  const { corpo } = b.chiamate.at(-1)!;
  assert.deepEqual([corpo.from, corpo.to, corpo.reply_to], ["Paolo x <report@prova.it>", ["rossi@studiorossi.it"], "io@prova.it"]);
  // Parte il report preparato, non il PDF mandato dall'app, e senza voti.
  assert.equal(corpo.attachments[0].content, (await b.chiedi("report", { id: "a", giorno: "2026-12-30" })).pdf);
  assert.doesNotMatch(corpo.text + corpo.html, /null|undefined|\/10|[Vv]oti/);
  assert.match(corpo.html, /Paolo &#60;x&#62;/);
  assert.match(corpo.text, /sono Paolo <x>\. Faccio il programmatore qui in zona\./);
  assert.match(corpo.text, /10 gennaio 2026/);
  assert.match((await invia()).errore, /già scritto/);
  assert.equal(spedite(), 2);

  await b.chiedi("revoca", { id: "a" });
  assert.match((await invia()).errore, /Manca il consenso/);
  assert.equal(spedite(), 2);
});

test("contatto: si salva, si ritrova in elenco e «non ricontattare» ferma la mail", async () => {
  const contatto = async (id: string) => (await b.chiedi("scheda", { id })).contatto;
  assert.deepEqual(await contatto("b"), { stato: "da_contattare", note: "", richiamo: null });
  assert.equal((await b.chiedi("segui", { id: "b", stato: "contattata", note: "Risentire il titolare", richiamo: "2026-02-03" })).stato, 200);
  assert.deepEqual(await contatto("b"), { stato: "contattata", note: "Risentire il titolare", richiamo: "2026-02-03" });
  const bar = Object.values(await b.chiedi("elenco")).find((a: any) => a.id === "b") as any;
  assert.deepEqual([bar.contatto, bar.richiamo], ["contattata", "2026-02-03"]);
  for (const errato of [{ stato: "boh" }, { stato: "cliente", richiamo: "2026-02-31" }, { stato: "cliente", id: "manca" }]) assert.equal((await b.chiedi("segui", { id: "b", ...errato })).stato >= 400, true, JSON.stringify(errato));

  // Senza sito: basta il consenso, i voti non servono.
  const consenso = { id: "b", come: "Detto di sì al banco, dalla titolare", dato_il: "2026-01-10" };
  assert.equal((await b.chiedi("consenso", { ...consenso, cellulare: "333 123 4567" })).stato, 200);
  assert.equal((await b.chiedi("scheda", { id: "b" })).consensi[0].cellulare, "+393331234567");
  assert.match((await b.chiedi("invia", { id: "b", pdf: PDF })).errore, /Manca il consenso/); // vale solo per WhatsApp
  await b.chiedi("revoca", { id: "b" });
  await b.chiedi("consenso", { ...consenso, email: "bar@blu.it" });
  await b.chiedi("segui", { id: "b", stato: "no" });
  assert.match((await b.chiedi("invia", { id: "b", pdf: PDF })).errore, /non ricontattare/);
  await b.chiedi("segui", { id: "b", stato: "interessata" });
  assert.match((await b.chiedi("invia", { id: "b", pdf: "PGh0bWw+" })).errore, /non è un PDF/);
  assert.equal((await b.chiedi("invia", { id: "b", pdf: PDF })).stato, 200);
  const { corpo } = b.chiamate.at(-1)!;
  assert.match(corpo.text, /non risulta un vostro sito/);
  assert.doesNotMatch(corpo.text + corpo.html, /null|undefined|\/10/);
});
