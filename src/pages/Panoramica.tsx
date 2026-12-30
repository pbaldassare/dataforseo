import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Attesa, Intestazione, Riquadro, Scelte, Sezione, Voto } from "../components/ui.tsx";
import { chiama, type Attivita } from "../lib/api.ts";
import { numero } from "../lib/formato.ts";
import { daRecuperare } from "./ElencoAttivita.tsx";
import { AREE, type Area } from "../../supabase/functions/_shared/controlli.ts";

const AREE_ID = ["seo", "geo", "aeo"] as const;
const NUMERI: [string, (a: Attivita) => unknown][] = [
  ["Attività", () => true],
  ["Cellulari", (a) => a.cellulare],
  ["Email", (a) => a.email],
  ["Analizzate", (a) => a.seo != null],
];

const media = (righe: Attivita[], area: Area) => {
  const v = righe.flatMap((a) => a[area] ?? []);
  return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null;
};

export default function Panoramica() {
  const { data, error, refetch } = useQuery({ queryKey: ["elenco"], queryFn: () => chiama<Attivita[]>("elenco") });
  const [params, setParams] = useSearchParams(), comune = params.get("comune") ?? "";
  const righe = useMemo(() => (data ?? []).filter((a) => !comune || a.comune === comune), [data, comune]);
  const settori = useMemo(() => Object.entries(Object.groupBy(righe, (a) => a.settore)).map(([nome, sue]) => ({ nome, sue: sue! })).sort((a, b) => b.sue.length - a.sue.length), [righe]);
  if (!data) return <Attesa errore={error} riprova={refetch} />;
  const comuni = Object.entries(Object.groupBy(data, (a) => a.comune)).sort((a, b) => b[1]!.length - a[1]!.length);
  const conta = (sue: Attivita[], f: (a: Attivita) => unknown) => numero(sue.filter(f).length);
  /** Il numero porta all'elenco già filtrato. */
  const elenco = (testo: string, filtri: Record<string, string>) => (
    <Link to={`/attivita?${new URLSearchParams({ ...(comune && { comune }), ...filtri })}`} className="link">
      {testo}
    </Link>
  );

  return (
    <>
      <Intestazione titolo="Panoramica" sotto="Le attività divise per comune e per settore, con i contatti trovati." />
      <div className="mb-4">
        <Scelte nome="Comune" voci={[["", data] as const, ...comuni].map(([nome, sue]) => ({ nome: nome || "Tutti i comuni", n: sue!.length, attivo: nome === comune, scegli: () => setParams(nome ? { comune: nome } : {}, { replace: true }) }))} />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Riquadro nome="Con cellulare" valore={elenco(conta(righe, (a) => a.cellulare), { cellulare: "si" })} />
        <Riquadro nome="Con email" valore={elenco(conta(righe, (a) => a.email), { email: "si" })} />
        <Riquadro nome="Siti analizzati" valore={elenco(conta(righe, (a) => a.seo != null), { stato: "analizzate" })} />
        <Riquadro nome="Senza sito" valore={elenco(conta(righe, (a) => !a.sito), { stato: "senza" })} />
        <Riquadro nome="Sito da recuperare" valore={elenco(conta(righe, daRecuperare), { stato: "recuperare" })} nota="Spento, vuoto, bloccato o in costruzione" />
        <Riquadro nome="Con consenso" valore={elenco(conta(righe, (a) => a.consenso), { stato: "consenso" })} nota="Si può scrivere solo a queste" />
      </div>
      <Sezione titolo="Settori" piatta>
        <table className="w-full">
          <thead className="bg-muted text-left max-xl:hidden">
            <tr className="[&>th]:px-3 [&>th]:py-3 first:[&>th]:pl-6">
              <th scope="col" className="etichetta">Settore</th>
              {NUMERI.map(([nome]) => (
                <th key={nome} scope="col" className="etichetta text-right">{nome}</th>
              ))}
              {AREE_ID.map((k) => (
                <th key={k} scope="col" className="etichetta" title={AREE[k].spiegazione}>{AREE[k].nome}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {settori.map(({ nome, sue }) => (
              <tr key={nome} className="hover:bg-muted/40 max-xl:grid max-xl:grid-cols-2 max-xl:gap-x-6 max-xl:gap-y-1.5 max-xl:px-6 max-xl:py-4 sm:max-xl:grid-cols-4 xl:[&>*]:px-3 xl:[&>*]:py-3 xl:first:[&>*]:pl-6">
                <th scope="row" className="text-left max-xl:col-span-full">{elenco(nome, { settore: nome })}</th>
                {NUMERI.map(([titolo, f]) => (
                  <td key={titolo} className="tabular-nums max-xl:flex max-xl:justify-between xl:text-right">
                    <span className="text-[13px] text-muted-foreground xl:hidden">{titolo}</span>
                    {conta(sue, f)}
                  </td>
                ))}
                {AREE_ID.map((k) => (
                  <td key={k} className="max-xl:flex max-xl:items-center max-xl:justify-between">
                    <span className="text-[13px] text-muted-foreground xl:hidden">{AREE[k].nome}</span>
                    <Voto valore={media(sue, k)} medio />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t px-6 py-3 text-[12px] text-muted-foreground">
          Voti medi da 0 a 10. {AREE_ID.map((k) => `${AREE[k].nome}: ${AREE[k].spiegazione}`).join("; ")}.
        </p>
      </Sezione>
    </>
  );
}
