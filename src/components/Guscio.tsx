import { LayoutDashboard, LogOut, Menu, Search, Settings, Store, Telescope } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../lib/api.ts";
import { cx } from "./ui.tsx";

const VOCI = [
  { a: "/", nome: "Panoramica", icona: LayoutDashboard },
  { a: "/attivita", nome: "Attività", icona: Store },
  { a: "/ricerche", nome: "Ricerche", icona: Telescope },
  { a: "/impostazioni", nome: "Impostazioni", icona: Settings },
];

function Navigazione({ larga }: { larga: boolean }) {
  return (
    <>
      <div className="flex h-16 items-center gap-3 px-4">
        <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-[12px] font-bold text-primary-foreground">
          DF
        </span>
        <span className={larga ? "text-[15px] font-semibold" : "sr-only"}>Dataforseo</span>
      </div>
      <nav aria-label="Principale" className="space-y-1 px-3 py-2">
        {VOCI.map(({ a, nome, icona: Icona }) => (
          <NavLink key={a} to={a} end={a === "/"} title={larga ? undefined : nome} className={({ isActive }) => cx("flex h-10 items-center gap-3 rounded-lg px-2.5 text-[14px] transition-colors hover:bg-rail-active/60", isActive && "bg-rail-active font-medium")}>
            <Icona aria-hidden className="h-5 w-5 shrink-0" strokeWidth={1.75} />
            <span className={larga ? undefined : "sr-only"}>{nome}</span>
          </NavLink>
        ))}
      </nav>
    </>
  );
}

export default function Guscio({ email, children }: { email: string; children: ReactNode }) {
  const [larga, setLarga] = useState(() => localStorage.getItem("dataforseo-barra") !== "stretta");
  const [aperto, setAperto] = useState(false);
  const { pathname } = useLocation();
  const naviga = useNavigate();
  useEffect(() => {
    setAperto(false);
    scrollTo(0, 0);
  }, [pathname]);

  function menu() {
    if (matchMedia("(max-width: 767px)").matches) return setAperto(true);
    localStorage.setItem("dataforseo-barra", larga ? "stretta" : "larga");
    setLarga(!larga);
  }
  function cerca(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q")).trim();
    if (q) naviga(`/attivita?${new URLSearchParams({ q })}`);
    e.currentTarget.reset();
  }

  return (
    <div className="flex min-h-dvh">
      <a href="#contenuto" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2">
        Vai al contenuto
      </a>
      <div className={cx("sticky top-0 hidden h-dvh shrink-0 overflow-hidden border-r bg-rail transition-[width] md:block", larga ? "w-60" : "w-16")}>
        <Navigazione larga={larga} />
      </div>
      {aperto && (
        <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} aria-label="Menu" onClose={() => setAperto(false)} onClick={(e) => e.target === e.currentTarget && setAperto(false)} className="m-0 h-dvh max-h-none w-60 bg-rail p-0 text-foreground">
          <div className="h-full">
            <Navigazione larga />
          </div>
        </dialog>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-card px-4 sm:px-6">
          <button type="button" onClick={menu} aria-label="Menu" aria-expanded={larga} className="rounded-lg p-2 hover:bg-muted">
            <Menu aria-hidden className="h-5 w-5" />
          </button>
          <form role="search" onSubmit={cerca} className="relative max-w-md flex-1">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input name="q" type="search" enterKeyHint="search" aria-label="Cerca un'attività" placeholder="Cerca un'attività…" className="campo pl-9" />
          </form>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden max-w-48 truncate text-[13px] text-muted-foreground lg:block">{email}</span>
            <span aria-hidden className="hidden h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-[12px] font-semibold uppercase text-primary sm:flex">
              {email.slice(0, 2)}
            </span>
            <button type="button" onClick={() => supabase.auth.signOut({ scope: "local" })} className="inline-flex h-10 items-center gap-2 rounded-lg px-2 text-[14px] hover:bg-muted sm:px-3">
              <LogOut aria-hidden className="h-4 w-4" />
              <span className="max-sm:sr-only">Esci</span>
            </button>
          </div>
        </header>
        <main id="contenuto" tabIndex={-1} className="w-full max-w-[1400px] flex-1 px-4 py-6 outline-none sm:px-8 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
