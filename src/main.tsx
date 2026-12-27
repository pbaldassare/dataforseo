import "@fontsource/lexend/latin-400.css";
import "@fontsource/lexend/latin-500.css";
import "@fontsource/lexend/latin-600.css";
import "@fontsource/lexend/latin-700.css";
import "./index.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import Guscio from "./components/Guscio.tsx";
import { Attesa } from "./components/ui.tsx";
import { supabase } from "./lib/api.ts";
import Accedi from "./pages/Accedi.tsx";
import ElencoAttivita from "./pages/ElencoAttivita.tsx";
import Impostazioni from "./pages/Impostazioni.tsx";
import Panoramica from "./pages/Panoramica.tsx";
import Ricerche from "./pages/Ricerche.tsx";
import SchedaAttivita from "./pages/SchedaAttivita.tsx";

const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } } });

function App() {
  const [sessione, setSessione] = useState<Session | null>();
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_, s) => {
      if (!s) client.clear();
      setSessione(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  if (sessione === undefined) return <Attesa errore={null} riprova={() => {}} />;
  if (!sessione) return <Accedi />;
  return (
    <Guscio email={sessione.user.email ?? ""}>
      <Routes>
        <Route path="/" element={<Panoramica />} />
        <Route path="/attivita" element={<ElencoAttivita />} />
        <Route path="/attivita/:id" element={<SchedaAttivita />} />
        <Route path="/ricerche" element={<Ricerche />} />
        <Route path="/impostazioni" element={<Impostazioni />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Guscio>
  );
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
    <Toaster position="bottom-right" richColors closeButton toastOptions={{ style: { fontFamily: "inherit" } }} />
  </QueryClientProvider>,
);
