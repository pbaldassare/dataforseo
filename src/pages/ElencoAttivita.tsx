import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, List, Map as IconaMappa, Search } from "lucide-react";
import { lazy, Suspense, useDeferredValue, useMemo } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Attesa, Bottone, cx, Intestazione, Pillola, Scelte, Tendina, Voto, type Tono } from "../components/ui.tsx";
import { chiama, type Attivita } from "../lib/api.ts";
import { data as giorno, maiuscola, numero, telefono } from "../lib/formato.ts";
import { interroga } from "../lib/interroga.ts";
import { AREE } from "../../supabase/functions/_shared/controlli.ts";
import { CONTATTO } from "../../supabase/functions/_shared/proposta.ts";

const Mappa = lazy(() => import("../components/Mappa.tsx"));
const PER_PAGINA = 50;
const AREE_ID = ["seo", "geo", "aeo"] as const;
const ESEMPI = ["ristoranti a Sirmione senza sito", "hotel con email e SEO sotto 5", "dentisti con cellulare o email"];

/** La lettura del sito ha trovato un problema. */
export const daRecuperare = (a: Attivita) => a.sito && !a.catena && a.stato_sito && a.stato_sito !== "Analizzato";

const STATI: [string, string, (a: Attivita) => unknown][] = [
  ["", "Tutte", () => true],
  ["analizzate", "Analizzate", (a) => a.seo != null],
  ["senza", "Senza sito", (a) => !a.sito],
  ["recuperare", "Sito da recuperare", daRecuperare],
  ["consenso", "Con consenso", (a) => a.consenso],
  ["inviate", "Report inviato", (a) => a.inviata],
];

const DA_RICHIAMARE = "Da richiamare entro oggi";
const daRichiamare = (a: Attivita) => a.richiamo != null && a.contatto !== "no" && a.richiamo <= new Date().toLocaleDateString("sv-SE");

/** Perché manca il voto. */
export function statoSito(a: Pick<Attivita, "sito" | "catena" | "stato_sito" | "seo">): [Tono, string] | null {
  if (!a.sito) return ["neutro", "Nessun sito"];
  if (a.catena) return ["neutro", "Sito di una catena o di un portale"];
  if (a.seo == null && a.stato_sito === "Analizzato") return ["neutro", "Da analizzare"];
  if (a.seo == null || a.stato_sito !== "Analizzato") return [/casinò|risponde|trovata|chiusa/.test(a.stato_sito ?? "") ? "problema" : "attenzione", a.stato_sito ?? "Da analizzare"];
  return null;
}

export default function ElencoAttivita() {
  const { data, error, refetch } = useQuery({ queryKey: ["elenco"], queryFn: () => chiama<Attivita[]>("elenco") });
  // I filtri stanno nell'indirizzo: tornando da una scheda si ritrova l'elenco com'era.
  const [params, setParams] = useSearchParams();
  const naviga = useNavigate();
  const { pathname, search } = useLocation();
  const p = (k: string) => params.get(k) ?? "";
  const imposta = (nuovi: Record<string, string>) =>
    setParams((prima) => {
      const n = new URLSearchParams(prima);
      if (!("pagina" in nuovi) && !("vista" in nuovi)) n.delete("pagina");
      for (const [k, v] of Object.entries(nuovi)) v ? n.set(k, v) : n.delete(k);
      return n;
    }, { replace: true });

  const comune = p("comune"), settore = p("settore"), categoria = p("categoria"), contatto = p("contatto"), ordina = p("ordina"), mappa = p("vista") === "mappa";
  const q = useDeferredValue(p("q"));
  const comuni = useMemo(() => [...new Set((data ?? []).map((a) => a.comune))].sort(), [data]);
  const domanda = useMemo(() => interroga(q, comuni), [q, comuni]);
  const conCellulare = p("cellulare") !== "", conEmail = p("email") !== "";
  const base = useMemo(
    () => (data ?? []).filter((a) => (!comune || a.comune === comune) && (!settore || a.settore === settore) && (!categoria || a.categoria === categoria) && (!contatto || (contatto === DA_RICHIAMARE ? daRichiamare(a) : CONTATTO[a.contatto] === contatto)) && (!conCellulare || a.cellulare) && (!conEmail || a.email) && domanda.prova(a)),
    [data, comune, settore, categoria, contatto, conCellulare, conEmail, domanda],
  );
  const stato = STATI.find(([k]) => k === p("stato")) ?? STATI[0];
  const righe = useMemo(() => {
    const r = base.filter(stato[2]), campo = ordina.replace("-", "") as "seo" | "geo" | "aeo", verso = ordina.startsWith("-") ? -1 : 1;
    if (ordina === "-nome") return r.reverse();
    // senza voto sempre in fondo
    return AREE_ID.includes(campo) ? r.sort((a, b) => (a[campo] == null ? 1 : 0) - (b[campo] == null ? 1 : 0) || verso * ((a[campo] ?? 0) - (b[campo] ?? 0))) : r;
  }, [base, stato, ordina]);
  if (!data) return <Attesa errore={error} riprova={refetch} />;

  const settori = [...new Set(data.map((a) => a.settore))].sort();
  const categorie = [...new Set(data.filter((a) => (!comune || a.comune === comune) && (!settore || a.settore === settore)).flatMap((a) => a.categoria ?? []))].sort();
  const pagine = Math.max(1, Math.ceil(righe.length / PER_PAGINA)), pagina = Math.min(pagine, Math.max(1, Number(p("pagina")) || 1));
  const visibili = righe.slice((pagina - 1) * PER_PAGINA, pagina * PER_PAGINA);

  const Colonna = ({ id, nome, titolo }: { id: string; nome: string; titolo?: string }) => {
    const su = ordina === id || (id === "nome" && !ordina), giu = ordina === "-" + id, Freccia = giu ? ArrowDown : ArrowUp;
    return (
      <th scope="col" aria-sort={su ? "ascending" : giu ? "descending" : undefined} className="px-3 py-3 first:pl-6 [&:not(:first-child)]:w-[108px]">
        <button type="button" title={titolo} onClick={() => imposta({ ordina: su ? "-" + id : id === "nome" ? "" : id })} className="etichetta group inline-flex items-center gap-1 hover:text-foreground">
          {nome}
          <Freccia aria-hidden className={cx("h-3 w-3", su || giu ? "text-primary" : "opacity-0 group-hover:opacity-50")} />
        </button>
      </th>
    );
  };

  return (
    <>
      <Intestazione
        titolo="Attività"
        sotto={[settore, comune || comuni.join(", ")].filter(Boolean).join(" · ")}
        azioni={
          <Bottone variante="bordo" onClick={() => imposta({ vista: mappa ? "" : "mappa" })}>
            {mappa ? <List aria-hidden className="h-4 w-4" /> : <IconaMappa aria-hidden className="h-4 w-4" />}
            {mappa ? "Vedi l'elenco" : "Vedi sulla mappa"}
          </Bottone>
        }
      />
      <div className="relative mb-2">
        <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <input type="search" aria-label="Cerca nell'elenco" aria-describedby="capito" autoComplete="off" placeholder="Scrivi che cosa cerchi…" value={p("q")} onChange={(e) => imposta({ q: e.target.value })} className="campo h-12 pl-12 text-[15px]" />
      </div>
      <div id="capito" aria-live="polite" className="mb-4 flex min-h-6 flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground">
        {domanda.capito.length ? (
          <>Ho capito: {domanda.capito.map((c, i) => <Pillola key={i}>{c}</Pillola>)}</>
        ) : (
          <>
            Per esempio:
            {ESEMPI.map((e) => (
              <button key={e} type="button" onClick={() => imposta({ q: e })} className="link">
                {e}
              </button>
            )).flatMap((b, i) => (i ? [<span key={i} aria-hidden>·</span>, b] : [b]))}
          </>
        )}
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tendina nome="Comune" tutti="Tutti i comuni" voci={comuni} valore={comune} scegli={(v) => imposta({ comune: v, categoria: "" })} />
        <Tendina nome="Settore" tutti="Tutti i settori" voci={settori} valore={settore} scegli={(v) => imposta({ settore: v, categoria: "" })} />
        <Tendina nome="Categoria" tutti="Tutte le categorie" voci={categorie} valore={categoria} scegli={(v) => imposta({ categoria: v })} />
        <Tendina nome="Contatto" tutti="Tutti i contatti" voci={[DA_RICHIAMARE, ...Object.values(CONTATTO)]} valore={contatto} scegli={(v) => imposta({ contatto: v })} />
        {/* Dove la tabella diventa un elenco di schede mancano le intestazioni da toccare. */}
        <select aria-label="Ordina" value={ordina} onChange={(e) => imposta({ ordina: e.target.value })} className={cx("campo", !mappa && "xl:hidden", mappa && "hidden")}>
          <option value="">Ordina per nome</option>
          <option value="-nome">Ordina per nome, dalla Z</option>
          {AREE_ID.flatMap((k) => [<option key={k} value={k}>{AREE[k].nome}, prima i più bassi</option>, <option key={"-" + k} value={"-" + k}>{AREE[k].nome}, prima i più alti</option>])}
        </select>
      </div>
      <div className="mb-4 flex flex-wrap gap-x-5 gap-y-2">
        <Scelte nome="Filtra per stato" voci={STATI.map(([k, nome, filtro]) => ({ nome, n: base.filter(filtro).length, attivo: k === stato[0], scegli: () => imposta({ stato: k }) }))} />
        <Scelte
          nome="Filtra per contatto"
          voci={[
            { nome: "Con cellulare", n: righe.filter((a) => a.cellulare).length, attivo: conCellulare, scegli: () => imposta({ cellulare: conCellulare ? "" : "si" }) },
            { nome: "Con email", n: righe.filter((a) => a.email).length, attivo: conEmail, scegli: () => imposta({ email: conEmail ? "" : "si" }) },
          ]}
        />
      </div>
      {conEmail && <p className="mb-4 text-muted-foreground">Un indirizzo trovato online non è un consenso: per scrivere una proposta serve prima il loro sì.</p>}

      {righe.length === 0 ? (
        <div className="riquadro px-6 py-10 text-center">
          <p className="font-medium">Nessuna attività con questi filtri</p>
          <Bottone variante="bordo" className="mt-4" onClick={() => setParams({}, { replace: true })}>
            Togli i filtri
          </Bottone>
        </div>
      ) : mappa ? (
        <Suspense fallback={<Attesa errore={null} riprova={() => {}} />}>
          <Mappa righe={righe} da={pathname + search} />
        </Suspense>
      ) : (
        <>
          <div className="riquadro overflow-hidden">
            <table className="w-full xl:table-fixed">
              <thead className="bg-muted text-left max-xl:hidden">
                <tr>
                  <Colonna id="nome" nome="Attività" />
                  <th scope="col" className="etichetta w-[23%] px-3 py-3">Contatti</th>
                  <th scope="col" className="etichetta w-[19%] px-3 py-3">Sito</th>
                  {AREE_ID.map((k) => (
                    <Colonna key={k} id={k} nome={AREE[k].nome} titolo={AREE[k].spiegazione} />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {visibili.map((a) => {
                  const perche = statoSito(a), a_ = `/attivita/${encodeURIComponent(a.id)}`, state = { da: pathname + search };
                  return (
                    <tr key={a.id} onClick={(e) => !(e.target as Element).closest("a,button") && naviga(a_, { state })} className="cursor-pointer hover:bg-muted/40 max-xl:grid max-xl:grid-cols-3 max-xl:gap-x-3 max-xl:gap-y-2 max-xl:px-4 max-xl:py-4 md:max-xl:grid-cols-6 md:max-xl:px-6 xl:[&>*]:px-3 xl:[&>*]:py-3 xl:first:[&>*]:pl-6">
                      <th scope="row" className="text-left font-normal [overflow-wrap:anywhere] max-xl:col-span-3">
                        <Link to={a_} state={state} className="link">
                          {a.nome}
                        </Link>
                        <span className="block text-[13px] text-muted-foreground">{[a.categoria && maiuscola(a.categoria), a.indirizzo, a.comune].filter(Boolean).join(" · ")}</span>
                        {(a.consenso || a.inviata || a.contatto !== "da_contattare" || a.richiamo) && (
                          <span className="mt-1 flex flex-wrap gap-1.5">
                            {a.contatto !== "da_contattare" && <Pillola tono={a.contatto === "no" ? "problema" : a.contatto === "contattata" ? "neutro" : "ok"}>{CONTATTO[a.contatto]}</Pillola>}
                            {a.richiamo && a.contatto !== "no" && <Pillola tono={daRichiamare(a) ? "attenzione" : "neutro"}>Richiamare il {giorno(a.richiamo)}</Pillola>}
                            {a.consenso && <Pillola tono="ok">Consenso dato</Pillola>}
                            {a.inviata && <Pillola>Report inviato il {giorno(a.inviata)}</Pillola>}
                          </span>
                        )}
                      </th>
                      <td className="text-[13px] max-xl:col-span-3 max-md:flex max-md:flex-wrap max-md:gap-x-4">
                        {[a.cellulare, a.telefono].map((t) => t && <a key={t} href={`tel:${t}`} className="block w-fit whitespace-nowrap tabular-nums underline-offset-4 hover:underline">{telefono(t)}</a>)}
                        {a.email && <span className="block [overflow-wrap:anywhere]">{a.email}</span>}
                      </td>
                      <td className="max-xl:col-span-3">
                        {a.sito && (
                          <a href={`https://${a.sito}`} target="_blank" rel="noreferrer" className="block truncate text-[13px] text-primary underline-offset-4 hover:underline">
                            {a.sito}
                          </a>
                        )}
                        {perche && <Pillola tono={perche[0]}>{perche[1]}</Pillola>}
                      </td>
                      {AREE_ID.map((k) => (
                        <td key={k} className={a.seo == null ? "max-xl:hidden" : undefined}>
                          <span className="etichetta mr-2 xl:hidden">
                            {AREE[k].nome}
                          </span>
                          <Voto valore={a[k]} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagine pagina={pagina} pagine={pagine} totale={righe.length} per={PER_PAGINA} vai={(n) => { imposta({ pagina: String(n) }); scrollTo(0, 0); }} />
        </>
      )}
    </>
  );
}

export function Pagine({ pagina, pagine, totale, per, vai }: { pagina: number; pagine: number; totale: number; per: number; vai: (n: number) => void }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 tabular-nums">
      <p aria-live="polite" className="text-muted-foreground">
        {numero((pagina - 1) * per + 1)}–{numero(Math.min(pagina * per, totale))} di <b className="font-semibold text-foreground">{numero(totale)}</b>
      </p>
      {pagine > 1 && (
        <nav aria-label="Pagine" className="flex items-center gap-2">
          <Bottone variante="bordo" disabled={pagina === 1} onClick={() => vai(pagina - 1)}>
            Precedente
          </Bottone>
          <span className="px-1">
            {pagina} di {pagine}
          </span>
          <Bottone variante="bordo" disabled={pagina === pagine} onClick={() => vai(pagina + 1)}>
            Successiva
          </Bottone>
        </nav>
      )}
    </div>
  );
}
