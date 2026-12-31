import assert from "node:assert/strict";
import { test } from "node:test";
import { automatico, componiWhatsapp, confronto, copione, gruppo, punti, type Soggetto } from "../supabase/functions/_shared/proposta.ts";

const a = (altro: Partial<Soggetto> = {}): Soggetto => ({ nome: "Bar Blu", comune: "Sirmione", categoria: "bar", sito: "barblu.it", stato_sito: "Analizzato", catena: false, controlli: null, ...altro });
const m = { nome: "Paolo", presentazione: "Lavoro qui in zona.", link: "" };

test("proposta: ogni attività nel gruppo giusto, e niente accuse a chi ha solo bloccato i robot", () => {
  assert.equal(gruppo(a({ sito: null })), "senza");
  assert.equal(gruppo(a({ sito: null, catena: true })), null);
  assert.equal(gruppo(a({ stato_sito: "Non risponde" })), "guasto");
  assert.equal(gruppo(a({ stato_sito: "Non risponde", controlli: {} })), "guasto");
  for (const stato_sito of ["Blocca la lettura automatica", "Da verificare: sembra il sito di altri", "Rimanda a booking.com", "Attività chiusa", null]) assert.equal(gruppo(a({ stato_sito })), null, String(stato_sito));
  assert.equal(gruppo(a({ controlli: {} })), "analizzato");
  assert.deepEqual(punti(a({ catena: true })), []);
  assert.deepEqual([a({ sito: null }), a({ stato_sito: "Non risponde" }), a({ controlli: {} }), a({ sito: null, catena: true })].map(automatico), [true, true, false, false]);
});

test("proposta: testi senza buchi e confronto solo con numeri che lo reggono", () => {
  for (const x of [a({ sito: null, categoria: null }), a({ stato_sito: "Non risponde" }), a({ controlli: {} }), a({ controlli: { titolo: { ok: false }, domande: { ok: false } } })])
    for (const t of [copione(m, x), componiWhatsapp(m, x)]) assert.doesNotMatch(t, /null|undefined|\{/);
  assert.match(copione(m, a({ stato_sito: "Non risponde" })), /c'è un problema: il sito non si apre\./);
  const senza = a({ sito: null });
  assert.match(confronto(senza, { totale: 10, con_sito: 6 })!, /Tra le 10 .* 6 hanno un sito/);
  for (const v of [{ totale: 4, con_sito: 4 }, { totale: 10, con_sito: 4 }]) assert.equal(confronto(senza, v), null);
});
