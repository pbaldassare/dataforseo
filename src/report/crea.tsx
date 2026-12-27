import type { Scheda } from "../lib/api.ts";

/** Il generatore di PDF pesa: si carica solo quando serve. */
export async function creaReport(s: Scheda) {
  const [{ pdf }, { default: Report }] = await Promise.all([import("@react-pdf/renderer"), import("./Report.tsx")]);
  return pdf(<Report s={s} />).toBlob();
}

export function scarica(b: Blob, nome: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = `Analisi ${nome.replace(/[^\p{L}\p{N} .-]/gu, "").trim()}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
