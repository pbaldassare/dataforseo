import { Document, Font, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import l400 from "@fontsource/lexend/files/lexend-latin-400-normal.woff";
import l600 from "@fontsource/lexend/files/lexend-latin-600-normal.woff";
import l700 from "@fontsource/lexend/files/lexend-latin-700-normal.woff";
import type { Scheda } from "../lib/api.ts";
import { data, maiuscola, numero } from "../lib/formato.ts";
import { dove } from "../pages/SchedaAttivita.tsx";
import { apertura, confronto, gruppo, oggetto, punti } from "../../supabase/functions/_shared/proposta.ts";

Font.register({ family: "Lexend", fonts: [{ src: l400, fontWeight: 400 }, { src: l600, fontWeight: 600 }, { src: l700, fontWeight: 700 }] });
Font.registerHyphenationCallback((parola) => [parola]);

const BLU = "#2563eb", TESTO = "#0f172a", TENUE = "#475569", LINEA = "#e2e8f0";
const s = StyleSheet.create({
  pagina: { fontFamily: "Lexend", fontSize: 9.5, lineHeight: 1.45, color: TESTO, paddingTop: 36, paddingHorizontal: 40, paddingBottom: 46 },
  riga: { flexDirection: "row", alignItems: "center" },
  tenue: { color: TENUE },
  h1: { fontSize: 22, fontWeight: 700, lineHeight: 1.2 },
  h2: { fontSize: 13, fontWeight: 600, marginBottom: 8 },
  riquadro: { borderWidth: 1, borderColor: LINEA, borderRadius: 8, padding: 12 },
  piede: { position: "absolute", bottom: 22, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: TENUE },
});
/** Su Maps al posto del sito c'è spesso un profilo social o un portale. */
const NON_SITI = /(^|\.)(facebook|instagram|booking|airbnb|tripadvisor|google|linktr|paginegialle|thefork|business)\./;
const PRIMO_SITO = ["Che cosa offrite, con prezzi e foto vere", "Orari, indirizzo e telefono da toccare per chiamare", "Un modo semplice per prenotare o chiedere informazioni", "Una versione in inglese e in tedesco per i turisti"];

/** Solo per chi non ha un sito o ce l'ha guasto: i siti analizzati hanno il report preparato a mano. */
export default function Report({ s: scheda }: { s: Scheda }) {
  const { attivita: a, impostazioni: m, visibilita } = scheda, senza = gruppo(a) === "senza";
  const righe = dove(visibilita), vicini = confronto(a, scheda.vicini);
  const firma = m.nome || "Analisi del sito", oggi = data(new Date().toLocaleDateString("sv-SE"), "long");
  const primi = senza ? visibilita.ricerche.find((r) => r.tipo === "mappa")?.primi.filter((r) => r.dominio && !NON_SITI.test(r.dominio)) ?? [] : [];
  // Niente numero di pagina: con «render» e lineHeight insieme react-pdf 4.9 fa sparire tutto il piede.
  const Piede = () => (
    <View style={s.piede} fixed>
      <Text>{[m.nome, m.telefono, m.email].filter(Boolean).join("  ·  ")}</Text>
    </View>
  );
  const Invito = () => (
    <View wrap={false} style={{ marginTop: 14, borderRadius: 8, backgroundColor: "#eff4ff", borderWidth: 1, borderColor: "#c9d9fb", padding: 14 }}>
      <Text style={{ fontSize: 13, fontWeight: 600 }}>Ne parliamo?</Text>
      {m.presentazione ? <Text style={{ marginTop: 5 }}>{m.presentazione}</Text> : null}
      <Text style={{ marginTop: 2 }}>Bastano 15 minuti per decidere da dove partire.</Text>
      <View style={[s.riga, { marginTop: 8, justifyContent: "space-between" }]}>
        <Text style={{ fontWeight: 600 }}>{[m.nome, m.telefono, m.email].filter(Boolean).join("  ·  ")}</Text>
        {m.link ? (
          <Link src={m.link} style={{ backgroundColor: BLU, color: "#fff", fontWeight: 600, textDecoration: "none", borderRadius: 6, paddingVertical: 6, paddingHorizontal: 12 }}>
            Prenota una chiamata
          </Link>
        ) : null}
      </View>
    </View>
  );
  return (
    <Document title={oggetto(a)} author={firma} language="it">
      <Page size="A4" style={s.pagina}>
        <View style={[s.riga, { justifyContent: "space-between", marginBottom: 22 }]}>
          <View style={s.riga}>
            <View style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: BLU, alignItems: "center", justifyContent: "center", marginRight: 8 }}>
              <Text style={{ color: "#fff", fontSize: 9, fontWeight: 700, lineHeight: 1 }}>{firma.split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase()}</Text>
            </View>
            <Text style={{ fontSize: 11, fontWeight: 600 }}>{firma}</Text>
          </View>
          <Text style={s.tenue}>Preparato il {oggi}</Text>
        </View>

        <Text style={s.h1}>{a.nome}</Text>
        <View style={{ width: 40, height: 3, borderRadius: 2, backgroundColor: BLU, marginTop: 6, marginBottom: 8 }} />
        <Text style={s.tenue}>{[a.categoria && maiuscola(a.categoria), a.indirizzo, a.comune, a.sito].filter(Boolean).join("  ·  ")}</Text>
        <Text style={{ marginTop: 10, marginBottom: 14, fontSize: 10.5 }}>{[apertura(a), vicini].filter(Boolean).join(" ")}</Text>

        <Text style={s.h2}>{senza ? "Che cosa cambia con un sito" : "Che cosa abbiamo trovato"}</Text>
        {punti(a).map((p) => (
          <View key={p.titolo} wrap={false} style={[s.riquadro, { marginBottom: 8 }]}>
            <Text style={{ fontSize: 11, fontWeight: 600 }}>{p.titolo}</Text>
            <Text style={{ marginTop: 3 }}>{p.testo}</Text>
          </View>
        ))}

        {righe.length > 0 && (
          <View wrap={false} style={{ marginTop: 10 }}>
            <Text style={s.h2}>Dove comparite oggi</Text>
            <Text style={[s.tenue, { marginBottom: 4 }]}>
              Cercando «{visibilita.parola}»{visibilita.volume != null ? `, circa ${numero(visibilita.volume)} ricerche al mese` : ""}.
            </Text>
            {righe.map((r) => (
              <View key={r.nome} style={[s.riga, { justifyContent: "space-between", borderBottomWidth: 1, borderColor: LINEA, paddingVertical: 4 }]}>
                <Text style={{ fontWeight: 600 }}>{r.nome}</Text>
                <Text>{r.testo}</Text>
              </View>
            ))}
            {primi.length > 0 && <Text style={{ marginTop: 6 }}>Tra i primi su Google Maps hanno già un sito: {primi.map((r) => r.nome).join(", ")}.</Text>}
          </View>
        )}
        {senza && (
          <View wrap={false} style={{ marginTop: 14 }}>
            <Text style={s.h2}>Da dove cominciare</Text>
            {PRIMO_SITO.map((x) => <Text key={x} style={{ marginBottom: 3 }}>•  {x}</Text>)}
          </View>
        )}
        <Invito />
        <Piede />
      </Page>
    </Document>
  );
}
