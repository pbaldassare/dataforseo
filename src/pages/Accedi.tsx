import { Eye, EyeOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Bottone, Campo, useTitolo } from "../components/ui.tsx";
import { supabase } from "../lib/api.ts";

export default function Accedi() {
  useTitolo("Accedi");
  const [errore, setErrore] = useState("");
  const [attesa, setAttesa] = useState(false);
  const [visibile, setVisibile] = useState(false);

  async function entra(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setAttesa(true);
    setErrore("");
    const { error } = await supabase.auth.signInWithPassword({ email: String(d.get("email")).trim(), password: String(d.get("password")) });
    setAttesa(false);
    if (error) setErrore(error.status === 400 ? "Email o password non corrette." : "Accesso non riuscito. Riprova tra poco.");
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <span aria-hidden className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-[13px] font-bold text-primary-foreground">
            DF
          </span>
          <span className="text-lg font-semibold">Dataforseo</span>
        </div>
        <div className="riquadro px-6 py-7">
          <h1 className="text-[26px] font-bold leading-tight">Accedi</h1>
          <div className="mt-2 h-[3px] w-12 rounded-full bg-primary" />
          <form onSubmit={entra} className="mt-6 space-y-4">
            <Campo label="Email">{(p) => <input {...p} name="email" type="email" autoComplete="username" spellCheck={false} required autoFocus className="campo" />}</Campo>
            <Campo label="Password">
              {(p) => (
                <span className="relative block">
                  <input {...p} name="password" type={visibile ? "text" : "password"} autoComplete="current-password" required className="campo pr-11" />
                  <button type="button" onClick={() => setVisibile(!visibile)} aria-label={visibile ? "Nascondi la password" : "Mostra la password"} className="absolute right-1 top-1 rounded-md p-2 text-muted-foreground hover:text-foreground">
                    {visibile ? <EyeOff aria-hidden className="h-4 w-4" /> : <Eye aria-hidden className="h-4 w-4" />}
                  </button>
                </span>
              )}
            </Campo>
            {errore && (
              <p role="alert" className="text-destructive">
                {errore}
              </p>
            )}
            <Bottone type="submit" attesa={attesa} className="w-full">
              Accedi
            </Bottone>
          </form>
        </div>
        <p className="mt-4 text-[12px] text-muted-foreground">Usa l'account che hai già nel progetto Supabase. Entra solo chi è abilitato.</p>
      </div>
    </main>
  );
}
