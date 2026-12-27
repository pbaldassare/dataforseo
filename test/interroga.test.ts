import assert from "node:assert/strict";
import { test } from "node:test";
import type { Attivita } from "../src/lib/api.ts";
import { interroga } from "../src/lib/interroga.ts";

const COMUNI = ["Desenzano del Garda", "Lonato del Garda", "Sirmione"];
const a = (id: string, altro: Partial<Attivita>): Attivita => ({ id, nome: id, comune: "Sirmione", settore: "Servizi e imprese", categoria: null, indirizzo: null, telefono: null, cellulare: null, email: null, sito: null, stato_sito: null, catena: false, lat: 0, lon: 0, consenso: false, inviata: null, contatto: "da_contattare", richiamo: null, seo: null, geo: null, aeo: null, ...altro });
const TUTTE = [
  a("trattoria", { nome: "Da Mario", settore: "Ristorazione e bar", categoria: "ristorante", indirizzo: "Via Roma 1" }),
  a("bar", { nome: "Bar Sport", settore: "Ristorazione e bar", categoria: "bar", comune: "Desenzano del Garda", email: "bar@sport.it", sito: "sport.it", seo: 5, geo: 3, aeo: 1 }),
  a("barbiere", { nome: "Barbara", settore: "Bellezza e benessere", categoria: "parrucchiere", comune: "Lonato del Garda", cellulare: "+393331234567" }),
  a("albergo", { nome: "Villa Università", settore: "Alloggi", categoria: "hotel", indirizzo: "Piazza Roma, via Verdi", email: "info@hotel.it", sito: "hotel.it", seo: 8, geo: 8, aeo: 8, telefono: "+390309140000" }),
];
const trova = (frase: string) => TUTTE.filter(interroga(frase, COMUNI).prova).map((x) => x.id).join(" ");

test("barra: parole in qualsiasi ordine, singolare e plurale, senza accenti", () => {
  assert.equal(trova(""), "trattoria bar barbiere albergo");
  assert.equal(trova("ristoranti a Sirmione"), "trattoria");
  assert.equal(trova("sirmione RISTORANTE"), "trattoria");
  assert.equal(trova("alberghi"), "albergo");
  assert.equal(trova("universita"), "albergo");
  assert.equal(trova("alloggi"), "albergo");
  assert.equal(trova("bar"), "bar");
  assert.equal(trova("030914"), "albergo");
  assert.equal(trova("via roma"), "trattoria albergo");
  assert.equal(trova('"via roma"'), "trattoria");
});

test("barra: contatti, comuni e voti, con quello che ha capito", () => {
  assert.equal(trova("senza sito"), "trattoria barbiere");
  assert.equal(trova("con email e sito web"), "bar albergo");
  assert.equal(trova("con email e senza cellulare a desenzano"), "bar");
  assert.equal(trova("che non hanno sito né email"), "trattoria barbiere");
  assert.equal(trova("con cellulare o email"), "bar barbiere albergo");
  assert.equal(trova("sirmione e desenzano"), "trattoria bar albergo");
  assert.equal(trova("seo sotto 6"), "bar");
  assert.equal(trova("con SEO >= 5, voto geo più di 3"), "albergo");
  assert.deepEqual(interroga("Hotel a Desenzano senza sito e SEO<5", COMUNI).capito, ["SEO sotto 5", "Senza sito", "Desenzano del Garda", "«hotel»"]);
});

test("barra: una frase a metà o con simboli non svuota l'elenco e non si rompe", () => {
  for (const f of ["seo sotto", "seo <", "con", "senza ", "\"", "che hanno"]) assert.equal(trova(f), "trattoria bar barbiere albergo", f);
  for (const f of ["(", "[a", "\\", "c++", "*"]) assert.equal(trova(f), "", f);
});
