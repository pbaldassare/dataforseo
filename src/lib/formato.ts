export const numero = (n: number) => n.toLocaleString("it-IT", { useGrouping: "always" } as object);
export const decimale = (n: number) => n.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const dollari = (n: number) => n.toLocaleString("it-IT", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 3 });
/** Accetta sia «2026-12-27» sia una data con ora. */
export const data = (d: string, mese: "long" | "short" = "short") => new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString("it-IT", { day: "numeric", month: mese, year: "numeric" });
export const telefono = (t: string) => t.replace(/^\+39(\d{3})(\d+)$/, "$1 $2");
export const normalizza = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const maiuscola = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
