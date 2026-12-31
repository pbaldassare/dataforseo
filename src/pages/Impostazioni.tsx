import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { toast } from "sonner";
import { Attesa, Bottone, Campo, Intestazione, Pillola, Sezione } from "../components/ui.tsx";
import { chiama, type Impostazioni as Dati } from "../lib/api.ts";
import { ComeCollegare, Segreti } from "./Ricerche.tsx";

export default function Impostazioni() {
  const cache = useQueryClient();
  const { data, error, refetch } = useQuery({ queryKey: ["impostazioni"], queryFn: () => chiama<Dati>("impostazioni") });
  const salva = useMutation({ mutationFn: (d: object) => chiama("salva_impostazioni", d), onSuccess: () => (toast.success("Impostazioni salvate."), cache.invalidateQueries()), onError: (e) => toast.error(e.message) });
  if (!data) return <Attesa errore={error} riprova={refetch} />;
  const Stato = ({ ok }: { ok: boolean }) => <Pillola tono={ok ? "ok" : "attenzione"}>{ok ? "Collegato" : "Da collegare"}</Pillola>;

  return (
    <>
      <Intestazione titolo="Impostazioni" sotto="I tuoi contatti finiscono nel report e nella mail." />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Sezione titolo="Contatti e spesa">
          <form className="space-y-4" onSubmit={(e: FormEvent<HTMLFormElement>) => (e.preventDefault(), salva.mutate(Object.fromEntries(new FormData(e.currentTarget))))}>
            <Campo label="Nome o azienda">{(p) => <input {...p} name="nome" autoComplete="organization" maxLength={80} defaultValue={data.nome} className="campo" />}</Campo>
            <Campo label="Telefono">{(p) => <input {...p} name="telefono" type="tel" autoComplete="tel" maxLength={30} defaultValue={data.telefono} className="campo" />}</Campo>
            <Campo label="Presentazione" aiuto="Chi sei e dove lavori, in una o due frasi. Segue «Buongiorno, sono…» in mail, WhatsApp e telefonate.">{(p) => <textarea {...p} name="presentazione" rows={3} maxLength={300} placeholder="Faccio il programmatore qui in zona e aiuto le aziende a migliorare. Mi trovate su esempio.it." defaultValue={data.presentazione} className="campo h-auto py-2" />}</Campo>
            <Campo label="Email per le risposte">{(p) => <input {...p} name="email" type="email" autoComplete="email" defaultValue={data.email} className="campo" />}</Campo>
            <Campo label="Indirizzo mittente" aiuto="Deve stare su un dominio verificato in Resend, per esempio report@tuodominio.it.">{(p) => <input {...p} name="mittente" type="email" autoComplete="off" defaultValue={data.mittente} className="campo" />}</Campo>
            <Campo label="Link del pulsante «Prenota una chiamata»" aiuto="Il tuo calendario online o un link WhatsApp, che inizi con https://.">{(p) => <input {...p} name="link" type="url" pattern="https://.+" defaultValue={data.link} className="campo" />}</Campo>
            <Campo label="Limite di spesa al mese, in dollari" aiuto="Raggiunto il limite, le ricerche su DataForSEO si fermano.">{(p) => <input {...p} name="limite_usd" type="number" min={0} max={1000} step="0.01" required defaultValue={data.limite_usd} className="campo" />}</Campo>
            <Bottone type="submit" attesa={salva.isPending}>
              Salva
            </Bottone>
          </form>
        </Sezione>
        <div className="space-y-6">
          <Sezione titolo="DataForSEO" azioni={<Stato ok={data.collegati.dataforseo} />}>
            {data.collegati.dataforseo ? <p>DataForSEO gestisce Google, Maps, ChatGPT, Gemini e Claude. Il costo di Claude varia in base alla risposta e alle ricerche web.</p> : <ComeCollegare />}
          </Sezione>
          <Sezione titolo="Velocità dei siti" azioni={<Stato ok={data.collegati.pagespeed} />}>
            {data.collegati.pagespeed ? (
              <p>Quando rileggi un sito dalla sua scheda, Google ne misura la velocità da telefono. Può volerci un minuto.</p>
            ) : (
              <p>
                Crea una chiave API dalla guida di{" "}
                <a href="https://developers.google.com/speed/docs/insights/v5/get-started" target="_blank" rel="noreferrer" className="link">
                  Google PageSpeed
                </a>{" "}
                e incollala nei <Segreti>segreti di Supabase</Segreti> con il nome <code>DATAFORSEO_PAGESPEED_KEY</code>. Senza, la velocità resta fuori dal voto.
              </p>
            )}
          </Sezione>
          <Sezione titolo="Posta" azioni={<Stato ok={data.collegati.resend} />}>
            {data.collegati.resend ? (
              <p>La mail con il report si può inviare a chi ha dato il consenso.</p>
            ) : (
              <p>
                Crea una chiave API su{" "}
                <a href="https://resend.com/api-keys" target="_blank" rel="noreferrer" className="link">
                  Resend
                </a>{" "}
                e incollala nei <Segreti>segreti di Supabase</Segreti> con il nome <code>DATAFORSEO_RESEND_KEY</code>.
              </p>
            )}
          </Sezione>
        </div>
      </div>
    </>
  );
}
