// La mail che accompagna il report. La usano la funzione per spedire e l'app per l'anteprima.
import { AREE, type Area } from "./controlli.ts";
import { apertura, gruppo, oggetto as titolo, punti, type Soggetto } from "./proposta.ts";

export interface Mittente {
  nome: string;
  telefono: string;
  /** Chi sei, in una o due frasi. */
  presentazione: string;
  email: string;
  mittente: string;
  link: string;
}
const CAMPI = { nome: "nome", telefono: "telefono", presentazione: "presentazione", email: "email per le risposte", mittente: "indirizzo mittente", link: "link del pulsante" };
/** Che cosa manca nelle impostazioni per poter scrivere. */
export const mancanti = (m: Mittente) => Object.entries(CAMPI).filter(([k]) => !m[k as keyof Mittente]).map(([, nome]) => nome);

const sicuro = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const giorno = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });

export function componiMail(m: Mittente, a: Soggetto, consenso: { dato_il: string }) {
  const tre = punti(a), analizzato = gruppo(a) === "analizzato";
  const oggetto = titolo(a).replace(/\s+/g, " ").slice(0, 150);
  const chi = `sono ${m.nome}. ${m.presentazione}`;
  const inizio = `Ecco l'analisi che avete accettato di ricevere. ${apertura(a)}${analizzato ? " I voti vanno da 0 a 10." : ""}`;
  const elenco = analizzato ? "Da sistemare per prime:" : "In breve:";
  const invito = "Nel PDF allegato trovate i dettagli. Se volete, li guardiamo insieme: bastano 15 minuti.";
  const perche = `Ricevete questa mail perché il ${giorno(consenso.dato_il)} avete dato il consenso. Se non ne volete altre, rispondete «basta».`;
  const voti = analizzato ? (Object.entries(AREE) as [Area, (typeof AREE)[Area]][]) : [];

  const testo = [
    "Buongiorno,", chi, "", inizio, "",
    ...(voti.length ? [...voti.map(([k, v]) => `${v.nome} ${a[k]}/10 - ${v.spiegazione}`), ""] : []),
    ...(tre.length ? [elenco, ...tre.map((p, i) => `${i + 1}. ${p.titolo}. ${p.testo}`), ""] : []),
    invito, `Prenota una chiamata: ${m.link}`, "", m.nome, m.telefono, m.email, "", perche,
  ].join("\n");

  const p = (t: string, stile = "") => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#0f172a;${stile}">${t}</p>`;
  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${sicuro(oggetto)}</title></head>
<body style="margin:0;background:#f7fafc;font-family:Lexend,'Segoe UI',Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;border-collapse:separate;overflow:hidden">
<tr><td style="background:#2563eb;padding:18px 28px;color:#ffffff;font-size:16px;font-weight:600">${sicuro(m.nome)}</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0f172a">${sicuro(a.nome)}</h1>
${p(`Buongiorno,<br>${sicuro(chi)}`)}
${p(sicuro(inizio))}
${voti.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr>${voti
    .map(([k, v]) => `<td width="33%" valign="top" style="padding:12px;border:1px solid #e2e8f0;border-radius:8px"><div style="font-size:12px;font-weight:600;color:#475569">${v.nome}</div><div style="font-size:24px;font-weight:700;color:#0f172a">${a[k]}<span style="font-size:14px;font-weight:400;color:#475569">/10</span></div><div style="font-size:12px;line-height:1.4;color:#475569">${v.spiegazione}</div></td>`)
    .join('<td width="8"></td>')}</tr></table>` : ""}
${tre.length ? p(elenco, "font-weight:600;margin-bottom:8px") + `<ol style="margin:0 0 20px;padding-left:22px;font-size:15px;line-height:1.6;color:#0f172a">${tre.map((x) => `<li style="margin-bottom:8px"><b>${sicuro(x.titolo)}.</b> ${sicuro(x.testo)}</li>`).join("")}</ol>` : ""}
${p(sicuro(invito))}
<p style="margin:0 0 24px"><a href="${sicuro(m.link)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 22px;border-radius:8px">Prenota una chiamata</a></p>
${p(`${sicuro(m.nome)}<br>${sicuro(m.telefono)}<br>${sicuro(m.email)}`)}
<p style="margin:0;padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.5;color:#475569">${sicuro(perche)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { oggetto, testo, html };
}
