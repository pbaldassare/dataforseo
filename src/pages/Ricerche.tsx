import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDeferredValue, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Attesa, Bottone, cx, Finestra, Intestazione, Riquadro, Sezione } from "../components/ui.tsx";
import { chiama, type Ricerche as Dati } from "../lib/api.ts";
import { data as giorno, dollari, normalizza, numero } from "../lib/formato.ts";
import { Pagine } from "./ElencoAttivita.tsx";
import { conTesto, GEMINI_CODA, MOTORI, NOMI, parola, PREZZI, type Risultato, type Tipo, type Volume } from "../../supabase/functions/_shared/dataforseo.ts";

const PER_PAGINA = 25;
const progetto = new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split(".")[0];

/** Dove si incollano le chiavi: le scrive chi usa l'app, non passano mai da qui. */
export const Segreti = ({ children }: { children: ReactNode }) => (
  <a href={`https://supabase.com/dashboard/project/${progetto}/functions/secrets`} target="_blank" rel="noreferrer" className="link">
    {children}
  </a>
);

export function ComeCollegare() {
  return (
    <ol className="list-decimal space-y-1 pl-5">
      <li>
        Crea l'account su{" "}
        <a href="https://app.dataforseo.com/register" target="_blank" rel="noreferrer" className="link">
          DataForSEO
        </a>
        : non c'è nulla da scaricare, è un servizio online.
      </li>
      <li>
        Copia login e password API da{" "}
        <a href="https://app.dataforseo.com/api-access" target="_blank" rel="noreferrer" className="link">
          API Access
        </a>
        : la password API è diversa da quella con cui entri.
      </li>
      <li>
        Incollali nei <Segreti>segreti di Supabase</Segreti> con i nomi <code>DATAFORSEO_LOGIN</code> e <code>DATAFORSEO_PASSWORD</code>.
      </li>
    </ol>
  );
}

export default function Ricerche() {
  const cache = useQueryClient();
  const { data, error, refetch } = useQuery({ queryKey: ["ricerche"], queryFn: () => chiama<Dati>("ricerche") });
  const [parametri] = useSearchParams();
  const [q, setQ] = useState(parametri.get("categoria") ?? ""), filtro = useDeferredValue(normalizza(q.trim()));
  const [pagina, setPagina] = useState(1);
  const [scelto, setScelto] = useState(parametri.get("comune"));
  const [canale, setCanale] = useState(parametri.get("canale") === "ai" ? "ai" : "tutti");
  const motori = MOTORI.filter(m => canale === "tutti" || (canale === "ai" ? m !== "google" && m !== "mappa" : m === "google" || m === "mappa"));
  const [conferma, setConferma] = useState<{ tipo: "gemini" | "claude"; categoria: string; comune: string }>();
  const [aperta, setAperta] = useState<string>();
  const cerca = useMutation({
    mutationFn: (d: { tipo: Tipo; comune: string; categoria?: string; modalita?: "coda" | "ritira" }) =>
      chiama<{ nuova: boolean; costo?: number; inCoda?: boolean; ritirata?: boolean }>("cerca", d),
    onSuccess: (r) => {
      if (r.inCoda) toast.info(r.nuova ? "Gemini in coda. Controlla il risultato più tardi." : "Gemini sta ancora elaborando. Nessun costo aggiuntivo.");
      else if (r.ritirata) toast.success("Risultato Gemini salvato. Nessun costo aggiuntivo.");
      else toast.success(!r.nuova ? "Ricerca già disponibile. Nessuna spesa." : r.costo == null ? "Ricerca completata. Costo da verificare." : `Spesi ${dollari(r.costo)}.`);
      if (r.nuova) credito.reset();
      return cache.invalidateQueries();
    },
    onError: (e) => (toast.error(e.message), void cache.invalidateQueries({ queryKey: ["ricerche"] })),
  });
  const credito = useMutation({ mutationFn: () => chiama<{ credito: number | null }>("credito"), onError: (e) => toast.error(e.message) });
  if (!data) return <Attesa errore={error} riprova={refetch} />;

  const ultima = (chiave: string, tipo: Tipo) => data.ultime.find((u) => u.parola === chiave && u.tipo === tipo);
  const comuni = [...new Set(data.categorie.map((c) => c.comune))].sort(), comune = scelto && comuni.includes(scelto) ? scelto : comuni[0];
  const volumi = new Map((ultima(parola("tutte", comune), "volumi")?.risultati as Volume[] | undefined)?.map((v) => [v.parola, v.volume]));
  const righe = data.categorie.filter((c) => c.comune === comune && (!filtro || normalizza(c.categoria + " " + c.settore).includes(filtro)));
  const pagine = Math.max(1, Math.ceil(righe.length / PER_PAGINA)), qui = Math.min(pagina, pagine);
  const inCorso = (tipo: Tipo, categoria?: string) => cerca.isPending && cerca.variables.tipo === tipo && cerca.variables.comune === comune && cerca.variables.categoria === categoria;

  return (
    <>
      <Intestazione titolo="Ricerche" sotto="Confronta Google, Maps, ChatGPT, Gemini e Claude tramite DataForSEO. Ogni ricerca vale per tutta la categoria nel comune per sette giorni." />
      {!data.collegato && (
        <section aria-label="Collegare DataForSEO" className="mb-6 rounded-xl border border-warning/40 bg-warning/10 px-6 py-5">
          <h2 className="mb-2 text-[17px] font-semibold">DataForSEO non è ancora collegato</h2>
          <ComeCollegare />
        </section>
      )}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Riquadro nome="Speso questo mese" valore={dollari(data.speso)} />
        <Riquadro nome="Limite del mese" valore={dollari(data.limite)} nota={<>Oltre, le ricerche si fermano. <Link to="/impostazioni" className="link">Cambia</Link></>} />
        <Riquadro
          nome="Credito DataForSEO"
          valore={credito.data?.credito != null ? dollari(credito.data.credito) : "—"}
          nota={data.collegato && <button type="button" className="link" disabled={credito.isPending} onClick={() => credito.mutate()}>{credito.isPending ? "Controllo…" : "Controlla adesso, è gratis"}</button>}
        />
      </div>
      <Sezione
        titolo="Che cosa cercano le persone"
        piatta
        azioni={
          <Bottone variante="bordo" disabled={!data.collegato || cerca.isPending} attesa={inCorso("volumi")} onClick={() => cerca.mutate({ tipo: "volumi", comune })}>
            {NOMI.volumi} per tutte · {dollari(PREZZI.volumi)}
          </Bottone>
        }
      >
        <div className="flex flex-wrap gap-3 border-b px-6 py-3">
          <select aria-label="Comune" value={comune} onChange={(e) => (setScelto(e.target.value), setPagina(1))} className="campo max-w-60">
            {comuni.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <input type="search" aria-label="Cerca una categoria" placeholder="Cerca una categoria…" value={q} onChange={(e) => (setQ(e.target.value), setPagina(1))} className="campo max-w-sm" />
          <select aria-label="Canali di ricerca" value={canale} onChange={e => setCanale(e.target.value)} className="campo max-w-48">
            <option value="tutti">Tutti i canali</option>
            <option value="google">Google e Maps</option>
            <option value="ai">Assistenti AI</option>
          </select>
        </div>
        {cerca.isPending && <p role="status" className="border-b bg-muted px-6 py-3 text-sm">Ricerca in corso su {NOMI[cerca.variables.tipo]}. Può richiedere fino a due minuti.</p>}
        {cerca.isError && <p role="alert" className="border-b bg-warning/10 px-6 py-3 text-sm">
          <strong>{NOMI[cerca.variables.tipo]} · {cerca.variables.categoria} {cerca.variables.comune}</strong> {cerca.error.message}
          <button type="button" className="link ml-3" onClick={() => cerca.reset()}>Chiudi</button>
        </p>}
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Ricerche per categoria">
          <table className={cx("w-full", canale === "tutti" ? "min-w-[1080px]" : "min-w-[760px]")}>
            <thead className="bg-muted text-left">
              <tr className="[&>th]:px-3 [&>th]:py-3 first:[&>th]:pl-6">
                <th scope="col" className="etichetta">Ricerca</th>
                <th scope="col" className="etichetta text-right">Attività</th>
                <th scope="col" className="etichetta text-right">Al mese</th>
                {motori.map((m) => <th key={m} scope="col" className="etichetta">{NOMI[m]}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y">
              {righe.slice((qui - 1) * PER_PAGINA, qui * PER_PAGINA).map(({ categoria, attivita }) => {
                const chiave = parola(categoria, comune), fatte = MOTORI.some((m) => ultima(chiave, m)), volume = volumi.get(chiave);
                return (
                  <tr key={categoria} className="[&>*]:px-3 [&>*]:py-2.5 first:[&>*]:pl-6">
                    <th scope="row" className="text-left font-normal">
                      {fatte ? <button type="button" className="link text-left" onClick={() => setAperta(chiave)}>{chiave}</button> : chiave}
                    </th>
                    <td className="text-right tabular-nums">{numero(attivita)}</td>
                    <td className="text-right tabular-nums">{volume == null ? "—" : numero(volume)}</td>
                    {motori.map((tipo) => {
                      const u = ultima(chiave, tipo);
                      const inCoda = tipo === "gemini" && data.codaGemini?.find(x => x.parola === chiave);
                      return (
                        <td key={tipo}>
                          {u && <span className="block text-[13px] text-muted-foreground">Fatta il {giorno(u.creata_il)}</span>}
                          {inCoda ? <>
                            <span className="block text-[13px] text-muted-foreground">In coda dal {giorno(inCoda.creata_il)}</span>
                            <Bottone variante="bordo" className="h-9 whitespace-nowrap px-3 text-[13px]" disabled={!data.collegato || cerca.isPending} attesa={inCorso(tipo, categoria)}
                              aria-label={`Ritira gratis ${chiave} su Gemini`} onClick={() => cerca.mutate({ tipo, comune, categoria, modalita: "ritira" })}>Controlla gratis</Bottone>
                          </> : (!u || Date.now() - Date.parse(u.creata_il) > 7 * 864e5) && (
                            <Bottone variante="bordo" className="h-9 whitespace-nowrap px-3 text-[13px]" disabled={!data.collegato || cerca.isPending} attesa={inCorso(tipo, categoria)} aria-label={`Cerca ${chiave} su ${NOMI[tipo]}`} onClick={() => conTesto(tipo) ? setConferma({ tipo, comune, categoria }) : cerca.mutate({ tipo, comune, categoria })}>
                              {u ? "Rifai" : "Cerca"} · {tipo === "gemini" ? `da ${dollari(GEMINI_CODA)}` : `${tipo === "claude" ? "≈ " : ""}${dollari(PREZZI[tipo])}`}
                            </Bottone>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!righe.length && <p className="px-6 py-10 text-center text-muted-foreground">Nessuna categoria con questo nome.</p>}
        </div>
      </Sezione>
      {righe.length > 0 && <Pagine pagina={qui} pagine={pagine} totale={righe.length} per={PER_PAGINA} vai={setPagina} />}
      {aperta && <Risultati chiave={aperta} dati={data} chiudi={() => setAperta(undefined)} />}
      {conferma && (
        <Finestra titolo={`Cerca con ${NOMI[conferma.tipo]}`} chiudi={() => setConferma(undefined)}>
          <div className="space-y-4">
            <p className="font-medium">Mi consigli {parola(conferma.categoria, conferma.comune)}?</p>
            {conferma.tipo === "gemini" ?
              <p>In coda puoi chiudere la pagina e tornare entro 30 giorni. Dopo circa 45 minuti scegli «Controlla gratis» per salvare la risposta. La ricerca immediata attende fino a due minuti.</p> :
              <p>DataForSEO interroga Claude Haiku 4.5 con ricerca web. L’app riserva {dollari(PREZZI.claude)} sul budget mensile. Il costo effettivo dipende dal testo e dalle ricerche web e può superare la stima e il budget residuo.</p>}
            <div className="flex flex-wrap justify-end gap-3">
              <Bottone variante="bordo" onClick={() => setConferma(undefined)}>Annulla</Bottone>
              {conferma.tipo === "gemini" && <Bottone variante="bordo" disabled={cerca.isPending} onClick={() => { cerca.mutate({ ...conferma, modalita: "coda" }); setConferma(undefined); }}>In coda · {dollari(GEMINI_CODA)}</Bottone>}
              <Bottone disabled={cerca.isPending} onClick={() => { cerca.mutate(conferma); setConferma(undefined); }}>{conferma.tipo === "gemini" ? `Subito · ${dollari(PREZZI.gemini)}` : "Avvia ricerca"}</Bottone>
            </div>
          </div>
        </Finestra>
      )}
    </>
  );
}

function Risultati({ chiave, dati, chiudi }: { chiave: string; dati: Dati; chiudi: () => void }) {
  return (
    <Finestra titolo={chiave} chiudi={chiudi} larga>
      <div className="space-y-6">
        {MOTORI.map((tipo) => {
          const u = dati.ultime.find((x) => x.parola === chiave && x.tipo === tipo), righe = (u?.risultati ?? []) as Risultato[];
          if (!u) return null;
          return (
            <section key={tipo}>
              <h2 className="mb-2 font-semibold">
                {NOMI[tipo]} <span className="font-normal text-muted-foreground">il {giorno(u.creata_il)}{u.costo != null && ` · ${dollari(u.costo)}`}</span>
              </h2>
              {conTesto(tipo) ? <RispostaAI righe={righe} /> : <>
              {!righe.length && <p className="text-muted-foreground">Nessun risultato.</p>}
              <ol className="divide-y rounded-lg border">
                {righe.slice(0, 20).map((r, i) => (
                  <li key={i} className={cx("flex items-baseline gap-3 px-4 py-2", r.attivita && "bg-primary/5")}>
                    <span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">{r.posto}</span>
                    <span className="min-w-0 flex-1 break-words">
                      {r.attivita ? <Link to={`/attivita/${encodeURIComponent(r.attivita)}`} className="link">{r.nome}</Link> : r.nome}
                      <span className="block text-[12px] text-muted-foreground">{[r.ai && "Fonte della risposta AI", r.dominio].filter(Boolean).join(" · ")}</span>
                    </span>
                    {r.stelle != null && <span className="shrink-0 text-[13px] tabular-nums">{r.stelle.toLocaleString("it-IT")} stelle, {numero(r.recensioni ?? 0)} recensioni</span>}
                  </li>
                ))}
              </ol>
              {righe.length > 20 && <p className="mt-2 text-[12px] text-muted-foreground">Primi 20 di {numero(righe.length)}.</p>}
              </>}
            </section>
          );
        })}
      </div>
    </Finestra>
  );
}

function RispostaAI({ righe }: { righe: Risultato[] }) {
  const risposta = righe.find(r => r.evidenza === "risposta");
  const nomi = righe.filter(r => r.evidenza === "nome"), fonti = righe.filter(r => r.evidenza === "fonte");
  return (
    <div className="space-y-3 rounded-lg border p-4 text-sm">
      {risposta?.modello && <p className="text-muted-foreground">{risposta.modello}</p>}
      <div className="space-y-2 break-words">
        {risposta?.nome.split(/\n+/).map((riga, i) => (
          <p key={i} className={cx(/^#{1,6} /.test(riga) && "font-semibold")}>
            {riga.replace(/^#{1,6} /, "").split(/\*\*([^*]+)\*\*/g).map((parte, j) => j % 2 ? <strong key={j}>{parte}</strong> : parte)}
          </p>
        ))}
      </div>
      <h3 className="font-semibold">Nomi riconosciuti nel comune</h3>
      {nomi.length ? <ul className="flex flex-wrap gap-3">{nomi.map(r =>
        <li key={r.attivita}><Link className="link" to={`/attivita/${encodeURIComponent(r.attivita!)}`}>{r.nome}</Link></li>
      )}</ul> : <p>Nessun nome riconosciuto automaticamente.</p>}
      <h3 className="font-semibold">Fonti citate</h3>
      {fonti.length ? <ul className="list-disc space-y-1 break-words pl-5">{fonti.map(r =>
        <li key={r.url}>{r.url && /^https?:\/\//i.test(r.url) ? <a href={r.url} target="_blank" rel="noopener noreferrer" className="link">{r.nome}</a> : r.nome} · {r.dominio}</li>
      )}</ul> : <p>La risposta non include fonti.</p>}
    </div>
  );
}
