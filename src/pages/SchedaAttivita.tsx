import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Download, ExternalLink, FileText, Mail, MessageCircle, Minus, RefreshCw, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Attesa, Bottone, Campo, Finestra, Percorso, Pillola, Sezione, stileBottone, useTitolo } from "../components/ui.tsx";
import { chiama, type Scheda, type Visibilita } from "../lib/api.ts";
import { data as giorno, maiuscola, numero, telefono } from "../lib/formato.ts";
import { creaReport, scarica } from "../report/crea.tsx";
import { linkSocial } from "../lib/social.ts";
import { statoSito } from "./ElencoAttivita.tsx";
import { AREE, CONTROLLI, problemi, riempi, type Area, type Esiti } from "../../supabase/functions/_shared/controlli.ts";
import { conTesto, NOMI } from "../../supabase/functions/_shared/dataforseo.ts";
import { componiMail, mancanti } from "../../supabase/functions/_shared/mail.ts";
import { automatico, componiWhatsapp, CONTATTO, copione, gruppo } from "../../supabase/functions/_shared/proposta.ts";

const AREE_ID: Area[] = ["seo", "geo", "aeo"];
const REPORT = {
  senza: "Una pagina: perché serve un sito, chi si trova al posto loro e da dove cominciare.",
  guasto: "Una pagina: che cosa non va nel sito e come sistemarlo. Prima aprilo tu: potrebbe essere già tornato a posto.",
  analizzato: "Va ancora preparato. Finché non c'è, mail e WhatsApp restano fermi.",
};

const preparato = async (id: string, giorno: string) => (await fetch(`data:application/pdf;base64,${(await chiama<{ pdf: string }>("report", { id, giorno })).pdf}`)).blob();
/** Il PDF da mandare: il report preparato più recente, altrimenti quello creato dall'app. */
const allegato = (s: Scheda) => (s.report[0] ? preparato(s.attivita.id, s.report[0]) : creaReport(s));

export default function SchedaAttivita() {
  const { id = "" } = useParams();
  const cache = useQueryClient();
  const { data: s, error, refetch } = useQuery({ queryKey: ["scheda", id], queryFn: () => chiama<Scheda>("scheda", { id }) });
  const [finestra, setFinestra] = useState<"consenso" | "mail" | "whatsapp" | null>(null);
  useTitolo(s?.attivita.nome);
  const aggiorna = () => Promise.all([cache.invalidateQueries({ queryKey: ["scheda", id] }), cache.invalidateQueries({ queryKey: ["elenco"] })]);
  const onError = (e: Error) => toast.error(e.message);

  const analizza = useMutation({
    mutationFn: () => chiama<{ motivo: string | null; senzaVelocita?: boolean }>("analizza", { id }),
    onSuccess: ({ motivo, senzaVelocita }) => {
      if (motivo) toast.warning(motivo);
      else if (senzaVelocita) toast.warning("Controlli aggiornati, ma Google non ha misurato la velocità. Riprova più tardi o controlla la chiave.");
      else toast.success("Sito riletto: i controlli sono aggiornati.");
      return aggiorna();
    },
    onError,
  });
  const report = useMutation({
    mutationFn: async () => scarica(await creaReport(s!), s!.attivita.nome),
    onSuccess: () => mancanti(s!.impostazioni).length && toast.warning("Nel report mancano i tuoi contatti: completa le impostazioni."),
    onError,
  });
  const apri = useMutation({
    mutationFn: async ({ del, scheda }: { del: string; scheda: Window | null }) => {
      try {
        const file = await preparato(id, del);
        if (scheda) scheda.location.href = URL.createObjectURL(file);
        else scarica(file, s!.attivita.nome);
      } catch (e) {
        scheda?.close();
        throw e;
      }
    },
    onError,
  });
  const revoca = useMutation({ mutationFn: () => chiama("revoca", { id }), onSuccess: () => (toast.success("Consenso revocato: non si può più scrivere."), aggiorna()), onError });

  if (!s) return <Attesa errore={error} riprova={refetch} />;
  const a = s.attivita, perche = statoSito(a), consenso = s.consensi.find((c) => !c.revocato_il), tipo = gruppo(a), basta = s.contatto.stato === "no";
  const pronto = s.report.length > 0 || automatico(a);
  const social = linkSocial(a.social_overture?.profili ?? []);

  return (
    <>
      <Percorso da={{ nome: "Attività", a: "/attivita" }} qui={a.nome} />
      <header className="riquadro mb-6 px-6 py-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="min-w-0 break-words text-[26px] font-bold leading-tight">{a.nome}</h1>
          <div className="flex flex-wrap gap-1.5">
            <Pillola>{a.settore}</Pillola>
            {perche && <Pillola tono={perche[0]}>{perche[1]}</Pillola>}
            {consenso && <Pillola tono="ok">Consenso dato</Pillola>}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
          {a.categoria && <span>{maiuscola(a.categoria)}</span>}
          <span>{[a.indirizzo, a.comune].filter(Boolean).join(", ")}</span>
          {[...new Set([a.telefono, a.cellulare, a.cellulare_sito])].map((t) => t && <a key={t} href={`tel:${t}`} className="link">{telefono(t)}</a>)}
          {[...new Set([a.email_sito, a.email])].map((e) => e && <span key={e} className="break-all text-foreground">{e}</span>)}
          {a.sito && (
            <a href={`https://${a.sito}`} target="_blank" rel="noreferrer" className="link break-all">
              {a.sito}
            </a>
          )}
        </div>
        {social.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="text-muted-foreground">Social da Overture Maps · Da verificare</span>
            {social.map(({ nome, url }) => (
              <a key={url} href={url} target="_blank" rel="noreferrer" title={url} className="link inline-flex items-center gap-1">
                {nome}<ExternalLink aria-hidden className="h-3.5 w-3.5" />
              </a>
            ))}
          </div>
        )}
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          {a.controlli ? <Analisi a={a} esiti={a.controlli} /> : (
            <div className="riquadro px-6 py-10 text-center">
              <p className="font-medium">{a.sito ? (a.catena ? "Il sito è di una catena o di un portale" : perche?.[1]) : "Questa attività non ha un sito"}</p>
              <p className="mx-auto mt-1 max-w-md text-muted-foreground">{a.sito ? (a.catena ? "Non dice nulla su questa sede, quindi non viene analizzato." : "Questo sito non è stato analizzato. Puoi leggerlo adesso.") : "Nella mappa non risulta nessun sito proprio: si può proporre di crearlo."}</p>
              {a.sito && !a.catena && <Bottone variante="bordo" className="mt-4" attesa={analizza.isPending} onClick={() => analizza.mutate()}>Leggi il sito</Bottone>}
            </div>
          )}
          <Visibile v={s.visibilita} categoria={a.categoria} comune={a.comune} />
        </div>

        <aside className="space-y-6">
          {s.report.length > 0 && (
            <Sezione titolo="Report pronto">
              <div className="grid gap-2">
                {s.report.map((del) => (
                  // La scheda si apre subito, al clic: dopo l'attesa il browser la bloccherebbe.
                  <Bottone key={del} attesa={apri.isPending && apri.variables.del === del} onClick={() => apri.mutate({ del, scheda: window.open("") })}>
                    {!(apri.isPending && apri.variables.del === del) && <FileText aria-hidden className="h-4 w-4" />} Apri report del {giorno(del)}
                  </Bottone>
                ))}
              </div>
            </Sezione>
          )}
          <Sezione titolo="Contatto">
            <Segui s={s} fatto={aggiorna} />
          </Sezione>
          {pronto && !consenso && !basta && (
            <Sezione titolo="Che cosa dire">
              <p>«{copione(s.impostazioni, a)}»</p>
              <p className="mt-3 text-[13px] text-muted-foreground">
                Di persona o al telefono. Prima di chiamare controlla il numero nel{" "}
                <a href="https://registrodelleopposizioni.it" target="_blank" rel="noreferrer" className="link">Registro delle opposizioni</a>. Se dicono di sì, registra il consenso qui sotto.
              </p>
            </Sezione>
          )}
          {tipo && !s.report.length && (
            <Sezione titolo="Report">
              <p className="text-muted-foreground">{REPORT[tipo]}</p>
              {pronto && (
                <Bottone className="mt-4 w-full" attesa={report.isPending} onClick={() => report.mutate()}>
                  {!report.isPending && <Download aria-hidden className="h-4 w-4" />} Scarica il PDF
                </Bottone>
              )}
            </Sezione>
          )}
          {a.controlli && (
            <Sezione titolo="Lettura del sito">
              <p className="mb-4 text-muted-foreground">Pagina iniziale letta il {giorno(a.giorno!)}.</p>
              <Bottone variante="bordo" className="w-full" attesa={analizza.isPending} onClick={() => analizza.mutate()}>
                {!analizza.isPending && <RefreshCw aria-hidden className="h-4 w-4" />} Rileggi il sito
              </Bottone>
            </Sezione>
          )}
          <Sezione titolo="Consenso">
            {consenso ? (
              <>
                {consenso.email && <p className="break-words font-medium">{consenso.email}</p>}
                {consenso.cellulare && <p className="font-medium">WhatsApp {telefono(consenso.cellulare)}</p>}
                <p className="mt-1 break-words text-muted-foreground">
                  Dato il {giorno(consenso.dato_il)}. {consenso.come}
                </p>
                <div className="mt-4 grid gap-2">
                  {basta && <p className="text-destructive">Hai segnato di non ricontattarla: gli invii sono fermi.</p>}
                  {consenso.email && (
                    <Bottone disabled={!pronto || basta} onClick={() => setFinestra("mail")}>
                      <Mail aria-hidden className="h-4 w-4" /> Prepara la mail
                    </Bottone>
                  )}
                  {consenso.cellulare && (
                    <Bottone disabled={!pronto || basta} onClick={() => setFinestra("whatsapp")}>
                      <MessageCircle aria-hidden className="h-4 w-4" /> Prepara il WhatsApp
                    </Bottone>
                  )}
                  <Bottone variante="pericolo" attesa={revoca.isPending} onClick={() => confirm("Revocare il consenso? Non si potrà più scrivere a questa attività.") && revoca.mutate()}>
                    Revoca il consenso
                  </Bottone>
                </div>
              </>
            ) : (
              <>
                <p className="mb-4 text-muted-foreground">Per legge mail e WhatsApp con il report partono solo dopo il consenso, anche verso le aziende.</p>
                <Bottone variante="bordo" className="w-full" onClick={() => setFinestra("consenso")}>
                  Registra il consenso
                </Bottone>
              </>
            )}
          </Sezione>
          {s.invii.length > 0 && (
            <Sezione titolo="Mail inviate">
              <ul className="space-y-3">
                {s.invii.map((i) => (
                  <li key={i.giorno + i.email}>
                    <p className="font-medium">{giorno(i.giorno)}</p>
                    <p className="break-words text-[13px] text-muted-foreground">{i.oggetto}, a {i.email}</p>
                  </li>
                ))}
              </ul>
            </Sezione>
          )}
        </aside>
      </div>
      {finestra === "consenso" && <NuovoConsenso id={id} chiudi={() => setFinestra(null)} fatto={aggiorna} />}
      {finestra === "mail" && consenso && <Spedisci s={s} consenso={consenso} chiudi={() => setFinestra(null)} fatto={aggiorna} />}
      {finestra === "whatsapp" && consenso?.cellulare && <Whatsapp s={s} cellulare={consenso.cellulare} chiudi={() => setFinestra(null)} />}
    </>
  );
}

function Segui({ s, fatto }: { s: Scheda; fatto: () => unknown }) {
  const c = s.contatto;
  const salva = useMutation({ mutationFn: (d: object) => chiama("segui", { id: s.attivita.id, ...d }), onSuccess: () => (toast.success("Contatto aggiornato."), fatto()), onError: (e) => toast.error(e.message) });
  return (
    <form className="space-y-4" onSubmit={(e: FormEvent<HTMLFormElement>) => (e.preventDefault(), salva.mutate(Object.fromEntries(new FormData(e.currentTarget))))}>
      <Campo label="A che punto è">
        {(p) => (
          <select {...p} name="stato" defaultValue={c.stato} className="campo">
            {Object.entries(CONTATTO).map(([k, nome]) => <option key={k} value={k}>{nome}</option>)}
          </select>
        )}
      </Campo>
      <Campo label="Da richiamare il">{(p) => <input {...p} name="richiamo" type="date" defaultValue={c.richiamo ?? ""} className="campo" />}</Campo>
      <Campo label="Note">{(p) => <textarea {...p} name="note" rows={3} maxLength={2000} defaultValue={c.note} placeholder="Con chi hai parlato e che cosa ha detto" className="campo h-auto py-2" />}</Campo>
      <Bottone type="submit" variante="bordo" className="w-full" attesa={salva.isPending}>Salva</Bottone>
    </form>
  );
}

function Analisi({ a, esiti }: { a: Scheda["attivita"]; esiti: Esiti }) {
  const tre = problemi(esiti);
  return (
    <>
      <Sezione titolo="Da sistemare nella pagina iniziale">
        {tre.length ? (
          <ol className="space-y-5">
            {tre.map((p, i) => (
              <li key={p.id} className="flex gap-4">
                <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-[13px] font-semibold">
                  {i + 1}
                </span>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-[15px] font-semibold">{p.problema}</h3>
                  {esiti[p.id].nota && <p className="break-words text-[13px] text-muted-foreground">{esiti[p.id].nota}</p>}
                  <p>{riempi(p.perche, a)}</p>
                  <p>
                    <b className="font-medium">Che cosa fare:</b> {riempi(p.rimedio, a)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p>Tutti i controlli sono superati.</p>
        )}
      </Sezione>
      <Sezione titolo="Tutti i controlli" piatta>
        {AREE_ID.map((k) => {
          const voci = CONTROLLI.filter((c) => c.area === k), contano = voci.filter((c) => esiti[c.id]?.ok != null);
          return (
            <details key={k} className="group border-b last:border-b-0">
              <summary className="flex cursor-pointer items-center gap-3 px-6 py-3.5 hover:bg-muted/40">
                <span className="font-medium">{AREE[k].nome}</span>
                <span className="text-muted-foreground">
                  {contano.filter((c) => esiti[c.id].ok).length} superati su {contano.length}
                </span>
                <ChevronDown aria-hidden className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <ul className="divide-y border-t">
                {voci.map((c) => {
                  const e = esiti[c.id] ?? { ok: null };
                  const [Icona, tono, esito] = e.ok ? ([Check, "ok", "Superato"] as const) : e.ok === false ? ([X, "problema", "Da sistemare"] as const) : ([Minus, "neutro", "Non verificabile"] as const);
                  return (
                    <li key={c.id} className="flex items-start gap-3 px-6 py-3">
                      <Icona aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <p>{c.titolo}</p>
                        {e.nota && <p className="break-words text-[13px] text-muted-foreground">{e.nota}</p>}
                      </div>
                      <Pillola tono={tono}>{esito}</Pillola>
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
      </Sezione>
    </>
  );
}

/** Una riga per motore: posto, voto e recensioni, oppure che non compare. */
export function dove(v: Visibilita) {
  return v.ricerche.flatMap(({ tipo, suoi, totale }) => {
    const suo = suoi.find((r) => !r.ai), stelle = suo?.stelle ? `, ${suo.stelle.toLocaleString("it-IT")} stelle con ${numero(suo.recensioni ?? 0)} recensioni` : "";
    if (tipo === "chatgpt") return [{ nome: NOMI[tipo], ok: Boolean(suo), testo: suo ? "Citata nella risposta" : "Non citata nella risposta" }];
    if (conTesto(tipo)) {
      const nome = suoi.some(r => r.evidenza === "nome"), sito = suoi.some(r => r.evidenza === "fonte");
      const testo = nome && sito ? "Nome nel testo e sito tra le fonti" : nome ? "Nome rilevato nel testo" : sito ? "Sito tra le fonti" : "Nessuna corrispondenza rilevata";
      return [{ nome: NOMI[tipo], ok: nome || sito, testo }];
    }
    const riga = { nome: NOMI[tipo], ok: Boolean(suo), testo: suo ? `${suo.posto}° posto ${tipo === "google" ? "nella prima pagina" : `su ${totale}`}${stelle}` : `Non compare nei primi ${totale} risultati` };
    return tipo === "google" && suoi.some((r) => r.ai) ? [riga, { nome: "Risposta AI di Google", ok: true, testo: "Citata tra le fonti" }] : [riga];
  });
}

function Visibile({ v, categoria, comune }: { v: Visibilita; categoria: string | null; comune: string }) {
  const righe = dove(v), primi = v.ricerche.find((r) => r.tipo === "mappa")?.primi ?? [];
  return (
    <Sezione titolo="Dove compare">
      {!righe.length ? (
        <p className="text-muted-foreground">
          {v.parola ? <>Nessuna ricerca fatta per «{v.parola}». Si fa dalla pagina <Link to="/ricerche" className="link">Ricerche</Link> e vale per tutta la categoria.</> : "Manca la categoria: non si sa che cosa cercare."}
        </p>
      ) : (
        <>
          <p className="mb-3 text-muted-foreground">
            Cercando «{v.parola}»{v.volume != null && `, circa ${numero(v.volume)} ricerche al mese`}.
          </p>
          <dl className="divide-y">
            {righe.map((r) => (
              <div key={r.nome} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <dt className="font-medium">{r.nome}</dt>
                <dd><Pillola tono={r.ok ? "ok" : "attenzione"}>{r.testo}</Pillola></dd>
              </div>
            ))}
          </dl>
          {primi.length > 0 && <p className="mt-3 text-[13px] text-muted-foreground">Prime su Google Maps: {primi.map((r) => r.nome).join(", ")}.</p>}
        </>
      )}
      {categoria && <Link className="link mt-3 inline-block" to={`/ricerche?${new URLSearchParams({ categoria, comune, canale: "ai" })}`}>Confronta ChatGPT, Gemini e Claude</Link>}
    </Sezione>
  );
}

function NuovoConsenso({ id, chiudi, fatto }: { id: string; chiudi: () => void; fatto: () => unknown }) {
  const oggi = new Date().toLocaleDateString("sv-SE");
  const salva = useMutation({ mutationFn: (d: object) => chiama("consenso", { id, ...d }), onSuccess: () => (toast.success("Consenso registrato."), chiudi(), fatto()) });
  return (
    <Finestra titolo="Registra il consenso" chiudi={chiudi}>
      <form className="space-y-4" onSubmit={(e: FormEvent<HTMLFormElement>) => (e.preventDefault(), salva.mutate(Object.fromEntries(new FormData(e.currentTarget))))}>
        <p className="text-muted-foreground">Vale una richiesta scritta, un modulo firmato o una casella spuntata da loro. Non vale un indirizzo trovato sul web.</p>
        <Campo label="Email">{(p) => <input {...p} name="email" type="email" autoComplete="off" className="campo" />}</Campo>
        <Campo label="Cellulare per WhatsApp" aiuto="Compila solo i canali per cui ha detto di sì.">{(p) => <input {...p} name="cellulare" type="tel" autoComplete="off" className="campo" />}</Campo>
        <Campo label="Come l'ha dato" aiuto="È la tua prova: scrivi chi, dove e dov'è conservato.">
          {(p) => <textarea {...p} name="come" required minLength={10} maxLength={500} rows={3} placeholder="Modulo firmato in negozio dalla titolare, foto nella cartella Consensi" className="campo h-auto py-2" />}
        </Campo>
        <Campo label="Quando">{(p) => <input {...p} name="dato_il" type="date" required defaultValue={oggi} max={oggi} className="campo" />}</Campo>
        {salva.error && <p role="alert" className="text-destructive">{salva.error.message}</p>}
        <div className="flex justify-end gap-2">
          <Bottone variante="bordo" onClick={chiudi}>Annulla</Bottone>
          <Bottone type="submit" attesa={salva.isPending}>Salva il consenso</Bottone>
        </div>
      </form>
    </Finestra>
  );
}

const inBase64 = (b: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.onerror = () => no(new Error("Report non leggibile."));
    r.readAsDataURL(b);
  });

function Spedisci({ s, consenso, chiudi, fatto }: { s: Scheda; consenso: Scheda["consensi"][number]; chiudi: () => void; fatto: () => unknown }) {
  const a = s.attivita, manca = mancanti(s.impostazioni);
  const mail = componiMail(s.impostazioni, a, consenso);
  const invia = useMutation({ mutationFn: async () => chiama("invia", { id: a.id, ...(!s.report.length && { pdf: await inBase64(await creaReport(s)) }) }), onSuccess: () => (toast.success(`Mail inviata a ${consenso.email}.`), chiudi(), fatto()) });
  return (
    <Finestra titolo="Mail con il report" chiudi={chiudi} larga>
      <dl className="mb-4 grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">A</dt>
        <dd className="break-words font-medium">{consenso.email}</dd>
        <dt className="text-muted-foreground">Oggetto</dt>
        <dd className="break-words font-medium">{mail.oggetto}</dd>
        <dt className="text-muted-foreground">Allegato</dt>
        <dd>{s.report[0] ? `Report del ${giorno(s.report[0])}, in PDF` : "Il report in PDF"}</dd>
      </dl>
      <iframe title="Anteprima della mail" sandbox="" srcDoc={mail.html} className="h-[50dvh] w-full rounded-lg border" />
      {manca.length > 0 && (
        <p role="alert" className="mt-4 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3">
          Per inviarla manca: {manca.join(", ")}. <Link to="/impostazioni" className="link">Completa le impostazioni</Link>
        </p>
      )}
      {s.invii[0] && <p className="mt-4 text-muted-foreground">Ultima mail inviata il {giorno(s.invii[0].giorno)}.</p>}
      {invia.error && <p role="alert" className="mt-4 text-destructive">{invia.error.message}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Bottone variante="bordo" onClick={chiudi}>Annulla</Bottone>
        <Bottone disabled={manca.length > 0} attesa={invia.isPending} onClick={() => invia.mutate()}>Invia la mail</Bottone>
      </div>
    </Finestra>
  );
}

/** Il messaggio lo invia chi usa l'app, dal suo WhatsApp: qui si prepara soltanto. */
function Whatsapp({ s, cellulare, chiudi }: { s: Scheda; cellulare: string; chiudi: () => void }) {
  const m = s.impostazioni, testo = componiWhatsapp(m, s.attivita), pronto = Boolean(m.nome && m.presentazione);
  const pdf = useMutation({ mutationFn: async () => scarica(await allegato(s), s.attivita.nome), onError: (e) => toast.error(e.message) });
  return (
    <Finestra titolo="WhatsApp con il report" chiudi={chiudi}>
      <p className="mb-3">A <b className="font-medium">{telefono(cellulare)}</b></p>
      <p className="whitespace-pre-wrap break-words rounded-lg border bg-muted px-4 py-3">{testo}</p>
      {pronto ? (
        <p className="mt-4 text-muted-foreground">Scarica il PDF, apri WhatsApp e allegalo: il messaggio parte solo quando lo invii tu.</p>
      ) : (
        <p role="alert" className="mt-4 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3">
          Mancano il tuo nome o la presentazione. <Link to="/impostazioni" className="link">Completa le impostazioni</Link>
        </p>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Bottone variante="bordo" attesa={pdf.isPending} onClick={() => pdf.mutate()}>Scarica il PDF</Bottone>
        {pronto && (
          <a href={`https://wa.me/${cellulare.slice(1)}?text=${encodeURIComponent(testo)}`} target="_blank" rel="noreferrer" className={stileBottone()}>
            Apri WhatsApp
          </a>
        )}
      </div>
    </Finestra>
  );
}
