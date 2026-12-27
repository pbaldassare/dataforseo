import { clsx, type ClassValue } from "clsx";
import { ChevronDown, ChevronRight, Loader2, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { twMerge } from "tailwind-merge";
import { decimale, maiuscola, normalizza, numero } from "../lib/formato.ts";

export const cx = (...x: ClassValue[]) => twMerge(clsx(x));

const varianti = {
  pieno: "bg-primary text-primary-foreground hover:bg-primary/90",
  bordo: "border border-input bg-card hover:bg-muted",
  pericolo: "border border-destructive/40 bg-card text-destructive hover:bg-destructive/10",
};
export const stileBottone = (variante: keyof typeof varianti = "pieno") => cx("inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-[14px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50", varianti[variante]);

export function Bottone({ variante, attesa, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: keyof typeof varianti; attesa?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || attesa} className={cx(stileBottone(variante), className)}>
      {attesa && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Campo({ label, aiuto, children }: { label: string; aiuto?: ReactNode; children: (p: { id: string; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="etichetta block">
        {label}
      </label>
      {children({ id, "aria-describedby": aiuto ? id + "a" : undefined })}
      {aiuto && (
        <p id={id + "a"} className="text-[12px] text-muted-foreground">
          {aiuto}
        </p>
      )}
    </div>
  );
}

/** Menu a tendina dove si scrive per trovare la voce. La prima riga, «tutti», toglie la scelta. */
export function Tendina({ nome, tutti, voci, valore, scegli }: { nome: string; tutti: string; voci: string[]; valore: string; scegli: (v: string) => void }) {
  const id = useId(), lista = useRef<HTMLUListElement>(null);
  const [testo, setTesto] = useState<string | null>(null); // null = chiusa
  const [attiva, setAttiva] = useState(0);
  const aperta = testo != null, q = normalizza(testo?.trim() ?? "");
  const trovate = q ? voci.filter((v) => normalizza(v).includes(q)) : ["", ...voci];
  useEffect(() => void lista.current?.children[attiva]?.scrollIntoView({ block: "nearest" }), [attiva, aperta]);

  function apri() {
    setTesto("");
    setAttiva(voci.indexOf(valore) + 1);
  }
  function prendi(v: string) {
    setTesto(null);
    if (v !== valore) scegli(v);
  }
  function tasto(e: KeyboardEvent) {
    const passo = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (passo) {
      e.preventDefault();
      if (aperta) setAttiva(Math.max(0, Math.min(trovate.length - 1, attiva + passo)));
      else apri();
    } else if (e.key === "Enter" && aperta) {
      e.preventDefault();
      if (attiva in trovate) prendi(trovate[attiva]);
    } else if (e.key === "Escape") setTesto(null);
  }

  return (
    <div className="relative">
      <input
        role="combobox" aria-label={nome} aria-expanded={aperta} aria-controls={id} aria-autocomplete="list" aria-activedescendant={aperta && attiva in trovate ? id + attiva : undefined} autoComplete="off"
        value={testo ?? maiuscola(valore)} placeholder={valore ? maiuscola(valore) : tutti}
        onClick={() => !aperta && apri()} onFocus={(e) => e.target.select()} onBlur={() => setTesto(null)} onKeyDown={tasto}
        onChange={(e) => { setTesto(e.target.value); setAttiva(0); }}
        className={cx("campo truncate pr-9", !valore && !aperta && "placeholder:text-foreground")}
      />
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
      {aperta && (
        <div className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-lg border bg-card shadow-lg">
          <ul ref={lista} id={id} role="listbox" aria-label={nome} className="max-h-72 overflow-y-auto overscroll-contain py-1">
            {trovate.map((v, i) => (
              // mousedown toglierebbe il fuoco al campo e chiuderebbe l'elenco prima del clic
              <li key={v} id={id + i} role="option" aria-selected={v === valore} onMouseDown={(e) => e.preventDefault()} onMouseMove={() => i !== attiva && setAttiva(i)} onClick={() => prendi(v)} className={cx("cursor-pointer px-3 py-2", i === attiva && "bg-muted", v === valore && "font-semibold")}>
                {v ? maiuscola(v) : tutti}
              </li>
            ))}
          </ul>
          {!trovate.length && <p role="status" className="px-3 pb-3 pt-2 text-muted-foreground">Nessuna voce con «{testo}»</p>}
        </div>
      )}
    </div>
  );
}

const toni = {
  ok: "border-success/30 bg-success/10 text-success",
  attenzione: "border-warning/40 bg-warning/10 text-[hsl(30_90%_28%)]",
  problema: "border-destructive/30 bg-destructive/10 text-destructive",
  neutro: "border-border bg-muted text-foreground/80",
};
export type Tono = keyof typeof toni;
/** Lo stato è sempre scritto: mai solo colore. */
export const Pillola = ({ tono = "neutro", children }: { tono?: Tono; children: ReactNode }) => (
  <span className={cx("inline-flex w-fit items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", toni[tono])}>{children}</span>
);

export const giudizio = (v: number): [Tono, string] => (v >= 8 ? ["ok", "Buono"] : v >= 5 ? ["attenzione", "Da migliorare"] : ["problema", "Insufficiente"]);

/** Voto con la sua barra. Il numero dice tutto: la barra serve a confrontare le righe. */
export function Voto({ valore, grande, medio }: { valore: number | null; grande?: boolean; medio?: boolean }) {
  if (valore == null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={cx("inline-flex items-center gap-2 tabular-nums", grande && "flex w-full flex-col items-stretch gap-3")}>
      <span className={grande ? "text-[26px] font-bold leading-none" : "min-w-6 font-medium"}>
        {medio ? decimale(valore) : valore}
        {grande && <span className="text-[14px] font-normal text-muted-foreground"> su 10</span>}
      </span>
      <span aria-hidden className={cx("h-1.5 overflow-hidden rounded-full bg-rail-active", grande ? "w-full" : "w-12")}>
        <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${valore * 10}%` }} />
      </span>
    </span>
  );
}

/** Filtri a pulsante, ognuno con quante attività trova. */
export const Scelte = ({ nome, voci }: { nome: string; voci: { nome: string; n: number; attivo: boolean; scegli: () => void }[] }) => (
  <div role="group" aria-label={nome} className="flex flex-wrap gap-1.5">
    {voci.map((v) => (
      <button key={v.nome} type="button" aria-pressed={v.attivo} onClick={v.scegli} className={cx("inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors", v.attivo ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/40")}>
        {v.nome}
        <span className={cx("text-[12px] tabular-nums", v.attivo ? "text-primary-foreground" : "text-muted-foreground")}>{numero(v.n)}</span>
      </button>
    ))}
  </div>
);

export function useTitolo(titolo?: string) {
  useEffect(() => {
    document.title = titolo ? `${titolo} · Dataforseo` : "Dataforseo";
  }, [titolo]);
}

export function Intestazione({ titolo, sotto, azioni }: { titolo: string; sotto?: ReactNode; azioni?: ReactNode }) {
  useTitolo(titolo);
  return (
    <header className="riquadro mb-6 flex flex-wrap items-center justify-between gap-4 px-6 py-5">
      <div className="min-w-0">
        <h1 className="break-words text-[26px] font-bold leading-tight">{titolo}</h1>
        <div className="mt-2 h-[3px] w-12 rounded-full bg-primary" />
        {sotto && <div className="mt-3 text-muted-foreground">{sotto}</div>}
      </div>
      {azioni && <div className="flex flex-wrap gap-2">{azioni}</div>}
    </header>
  );
}

export const Riquadro = ({ nome, valore, nota }: { nome: string; valore: ReactNode; nota?: ReactNode }) => (
  <div className="riquadro px-5 py-4">
    <p className="etichetta">{nome}</p>
    <p className="mt-1 text-[26px] font-bold leading-tight tabular-nums">{valore}</p>
    {nota && <p className="text-[12px] text-muted-foreground">{nota}</p>}
  </div>
);

export function Sezione({ titolo, azioni, children, piatta }: { titolo: string; azioni?: ReactNode; children: ReactNode; piatta?: boolean }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="riquadro overflow-hidden">
      <div className="flex min-h-[54px] flex-wrap items-center gap-3 border-b px-6 py-2.5">
        <h2 id={id} className="text-[17px] font-semibold">
          {titolo}
        </h2>
        {azioni && <div className="ml-auto">{azioni}</div>}
      </div>
      <div className={piatta ? undefined : "px-6 py-5"}>{children}</div>
    </section>
  );
}

export function Percorso({ da, qui }: { da: { nome: string; a: string }; qui: string }) {
  const { state } = useLocation();
  return (
    <nav aria-label="Percorso" className="mb-4 flex flex-wrap items-center gap-1 text-[13px] text-muted-foreground">
      <Link to={typeof state?.da === "string" ? state.da : da.a} className="link">
        {da.nome}
      </Link>
      <ChevronRight aria-hidden className="h-3.5 w-3.5" />
      <span aria-current="page" className="text-foreground">
        {qui}
      </span>
    </nav>
  );
}

/** Caricamento ed errore, uguali in tutte le pagine. */
export function Attesa({ errore, riprova }: { errore: Error | null; riprova: () => void }) {
  if (!errore)
    return (
      <p role="status" className="flex items-center gap-2 text-muted-foreground">
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Caricamento…
      </p>
    );
  return (
    <div role="alert" className="riquadro px-6 py-10 text-center">
      <p className="font-medium">{errore.message}</p>
      <Bottone variante="bordo" className="mt-4" onClick={riprova}>
        Riprova
      </Bottone>
    </div>
  );
}

/** Finestra nativa: il browser pensa a fuoco, Esc e sfondo. */
export function Finestra({ titolo, chiudi, children, larga }: { titolo: string; chiudi: () => void; children: ReactNode; larga?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const prima = document.activeElement as HTMLElement | null;
    ref.current!.showModal();
    ref.current!.querySelector<HTMLElement>("form input")?.focus(); // autoFocus di React arriva prima che la finestra sia aperta
    return () => prima?.focus();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={chiudi} className={cx("max-h-[90dvh] w-[calc(100%-2rem)] overscroll-contain rounded-xl border bg-card p-0 text-foreground", larga ? "max-w-3xl" : "max-w-lg")}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b bg-card px-6 py-3.5">
        <h1 id={id} className="text-[17px] font-semibold">
          {titolo}
        </h1>
        <button type="button" aria-label="Chiudi" onClick={chiudi} className="-mr-2 rounded-lg p-2 hover:bg-muted">
          <X aria-hidden className="h-4 w-4" />
        </button>
      </div>
      <div className="px-6 py-5">{children}</div>
    </dialog>
  );
}
