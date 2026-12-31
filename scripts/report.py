"""Report di un sito analizzato. Uso: python scripts/report.py <cartella>"""
# /// script
# requires-python = ">=3.10"
# dependencies = ["reportlab==5.1.0"]
# ///
import json
import sys
from datetime import date
from io import BytesIO
from pathlib import Path
from statistics import median
from urllib.parse import urlsplit

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen.canvas import Canvas

BASE = Path("dati/report")
W, H = A4
L, R = 37, W - 37
INK, TEAL, MUTED = "#0C333A", "#007669", "#456368"
PAPER, RULE, MINT = "#EFF6F4", "#D5E4E1", "#85E6C1"
ORANGE, BLUE = "#A3401B", "#2B6199"
NORMAL, BOLD, SERIF = "Helvetica", "Helvetica-Bold", "Times-Bold"
MESI = "gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre".split()


def numero(n):
    if n is None:
        return "n.d."
    return f"{n:,.2f}".rstrip("0").rstrip(".").translate(str.maketrans(",.", ".,"))


def confronto(mappa, attivita):
    """La mediana esclude solo le misure assenti, non le recensioni pari a zero."""
    righe = sorted(mappa["risultati"], key=lambda r: r["posto"])
    primi = [r for r in righe if 1 <= r["posto"] <= 10]
    if [r["posto"] for r in primi] != list(range(1, 11)):
        raise ValueError("Occorrono le prime dieci posizioni di Maps senza duplicati.")
    corrispondenze = [r for r in righe if r.get("attivita") == attivita]
    if len(corrispondenze) != 1:
        raise ValueError("Verificare l'abbinamento fra l'attività e la scheda Maps.")
    propria = corrispondenze[0]
    if not 1 <= propria["posto"] <= mappa["totale"]:
        raise ValueError("Posizione fuori dalla ricerca.")
    centro = {"nome": "Mediana dei primi 10", "posto": None}
    campioni = []
    for campo in ("stelle", "recensioni"):
        valori = [r[campo] for r in primi if r.get(campo) is not None]
        centro[campo] = median(valori) if valori else None
        campioni.append(len(valori))
    return [*primi[:3], centro, propria], campioni


class Report:
    def __init__(self, dati, testi, mappa):
        self.d, self.t, self.m = dati, testi, mappa
        self.buffer = BytesIO()
        self.c = Canvas(self.buffer, pagesize=A4, pageCompression=1, lang="it-IT")
        self.c.setTitle(testi["nome"] + " | Sito e visibilità locale")
        self.c.setAuthor(testi["autore"])
        self.giorno = date.fromisoformat(dati["giorno"])
        if mappa["giorno"] != dati["giorno"]:
            raise ValueError("La ricerca Maps e l'analisi devono riferirsi allo stesso giorno.")

    def box(self, x, y, w, h, color, radius=0):
        self.c.setFillColor(HexColor(color))
        self.c.roundRect(x, H-y-h, w, h, radius, stroke=0, fill=1)

    def label(self, x, y, text, size=10, font=NORMAL, color=INK, width=None, align="left"):
        c = self.c
        w = c.stringWidth(text, font, size)
        left = x - w * {"left": 0, "center": .5, "right": 1}[align]
        if left < L-1 or left+w > R+1 or (width is not None and w > width+.1):
            raise ValueError(f"Testo troppo lungo ({w:.1f} pt): {text}")
        c.setFillColor(HexColor(color))
        c.setFont(font, size)
        c.drawString(left, H-y, text)
        return w

    def para(self, x, y, text, width, lines, size=10, lead=13, color=INK, font=NORMAL):
        parts = simpleSplit(text, font, size, width)
        if len(parts) > lines:
            raise ValueError(f"Servono {len(parts)} righe su {lines}: {text}")
        for i, part in enumerate(parts):
            self.label(x, y+i*lead, part, size, font, color, width)

    def link(self, x, y, text, url):
        if urlsplit(url).scheme != "https" or not urlsplit(url).hostname:
            raise ValueError("Servono link HTTPS.")
        w = self.label(x, y, text, 9, BOLD, TEAL)
        self.box(x, y+2, w, .6, TEAL)
        self.c.linkURL(url, (x, H-y-4, x+w, H-y+9), relative=0)
        return x+w+16

    def frame(self, page, title, subtitle):
        c, d = self.c, self.giorno
        self.box(0, 0, W, 114, INK)
        # Motivo a curve di livello, ritagliato sul margine destro.
        c.saveState()
        p = c.beginPath()
        p.rect(R-117, H-114, 160, 76)
        c.clipPath(p, stroke=0)
        c.setLineWidth(.85)
        c.setStrokeColor(HexColor("#22605D"))
        for i in range(13):
            y = H-129+i*5
            c.bezier(R-117, y-24, R-42, y-32, R-64, y+42, W+7, y+29)
        c.restoreState()
        for i, h in enumerate([5, 9, 13]):
            self.box(L+5*i, 30-h, 3.2, h, MINT, 1)
        self.label(L+22, 29, "ANALISI DEL SITO" if page == 1 else self.t["nome"].upper(), 9, BOLD, MINT, 344)
        self.label(R, 29, f"{d.day} {MESI[d.month-1]} {d.year}".upper(), 9, BOLD, MINT, align="right")
        self.label(L, 71, title, 30, SERIF, "#FFFFFF", 407)
        self.label(L, 95, subtitle, 11, NORMAL, "#EDF9F3", 404)
        self.box(L, 794, R-L, .7, RULE)
        self.link(L, 814, self.t["autore"], self.t["link"])
        pages = 3 if self.d.get("social") else 2
        self.label(R, 814, f"{self.t['nome']}     /     0{page}    di    0{pages}", 9, BOLD, MUTED, 315, "right")

    def heading(self, y, text, caption):
        self.label(L, y, text, 18, SERIF, INK, 310)
        self.label(R, y-1, caption.upper(), 8.3, BOLD, TEAL, 200, "right")

    def scores(self):
        self.heading(146, "Come si presenta il sito", "Valutazioni interne su 10")
        for i, (key, name, color) in enumerate([
            ("seo", "Ricerca su Google", TEAL), ("geo", "Leggibilità per le AI", BLUE),
            ("aeo", "Risposte ai clienti", ORANGE)
        ]):
            n = self.d["voti"][key]
            x, y = L+178*i, 190
            if n is not None and not 0 <= n <= 10:
                raise ValueError("Voto fuori scala")
            self.c.setLineWidth(4.5)
            self.c.setStrokeColor(HexColor(RULE))
            self.c.circle(x+25, H-y, 21, fill=0)
            if n:
                self.c.setStrokeColor(HexColor(color))
                self.c.arc(x+4, H-y-21, x+46, H-y+21, 90, -36*n)
            self.label(x+25, y+6, str(n) if n is not None else "n.d.", 17, BOLD, color, 39, "center")
            self.label(x+57, y-1, key.upper(), 14, BOLD, color)
            self.label(x+57, y+14, name, 9.4, NORMAL, INK, 105)
            self.para(x, 232, self.t[key], 162, 3, 9.6, 12.5)
        self.para(L, 280, "I voti riflettono i controlli sulla home, ponderati per importanza. A pagina 2 trovi le posizioni e le citazioni misurate.",
                  R-L, 1, 9.2, color=MUTED)

    def audit(self):
        t = self.t
        self.box(L, 296, R-L, 78, "#FFF1E6", 7)
        self.label(L+14, 316, t["avviso"][0], 11.6, BOLD, ORANGE, R-L-28)
        self.para(L+14, 333, t["avviso"][1], R-L-28, 3, 10.1, 13.6)
        self.heading(405, "Controlli sul sito", t["campione"])
        if len(t["barre"]) != 5:
            raise ValueError("Specificare cinque controlli.")
        for i, (name, value, total) in enumerate(t["barre"]):
            if not 0 <= value <= total or total <= 0:
                raise ValueError("Controllo fuori scala")
            y = 429+i*21
            self.label(L, y, name, 10, NORMAL, INK, 195)
            self.box(241, y-7, 205, 7, RULE, 3)
            w = 205*value/total
            if w:
                self.box(241, y-7, w, 7, TEAL, min(3, w/2))
            self.label(R, y, f"{numero(value)}  /  {numero(total)}", 10, BOLD, TEAL if value else ORANGE, 105, "right")
        self.para(L, 535, t["nota"], R-L, 2, 9.4, 12, MUTED)
        self.heading(578, "Da dove cominciare", "In ordine di priorità")
        if len(t["azioni"]) != 3:
            raise ValueError("Specificare tre priorità.")
        for i, (title, body) in enumerate(t["azioni"]):
            y = 603+i*56
            self.label(L, y, f"0{i+1}", 13, BOLD, TEAL)
            self.label(L+30, y, title, 11.4, BOLD, INK, R-L-30)
            self.para(L+30, y+15, body, R-L-30, 2, 10.1, 13)
        x = L
        for label, url in t["fonti"]:
            x = self.link(x, 775, label, url)

    def maps(self):
        rows, samples = confronto(self.m, self.d["attivita"])
        n, rank = self.m["totale"], rows[-1]["posto"]
        self.heading(146, "Google Maps", f"{rank}° posto su {n} risultati")
        width = R-L
        self.box(L, 167, width, 5, RULE, 2)
        self.box(L, 167, width*9/(n-1), 5, TEAL, 2)
        x = L+width*(rank-1)/(n-1)
        for radius, color in [(7, "#FFFFFF"), (5, ORANGE)]:
            self.c.setFillColor(HexColor(color))
            self.c.circle(x, H-169.5, radius, stroke=0, fill=1)
        self.label(L, 188, "1°", 9, BOLD, TEAL)
        top = L + width*9/(n-1)
        if L+23 < x < R-30:
            self.label(x, 188, f"{rank}°", 9, BOLD, ORANGE, align="center")
        if L+23 < top < R-30 and abs(x-top) > 24:
            self.label(top, 188, "10°", 9, BOLD, TEAL, align="center")
        self.label(R, 188, f"{n}°", 9, BOLD, MUTED, align="right")
        for x, label in [(L+6, "POSTO"), (L+54, "ATTIVITÀ"), (332, "STELLE / 5"), (411, "RECENSIONI")]:
            self.label(x, 213, label, 8.3, BOLD, MUTED)
        high = max((r.get("recensioni") or 0 for r in rows), default=0) or 1
        for i, r in enumerate(rows):
            y = 234+23*i
            color, font = (TEAL, BOLD) if i == 4 else (INK, BOLD if i == 3 else NORMAL)
            if i >= 3:
                self.box(L, y-15, width, 23, PAPER if i == 3 else "#D9F3EA")
            else:
                self.box(L, y-15, width, .5, RULE)
            if r["posto"]:
                self.label(L+7, y, f'{r["posto"]}°', 10, font, color)
            name = self.t.get("nomi", {}).get(r["nome"], r["nome"])
            self.label(L+54, y, name, 9.7, font, color, 232)
            self.label(364, y, numero(r.get("stelle")), 10, font, color, 50, "center")
            reviews = r.get("recensioni")
            if reviews is not None:
                self.box(411, y-7, 87, 7, "#CADFDB", 2)
                if reviews:
                    w = 87*reviews/high
                    self.box(411, y-7, w, 7, TEAL if i == 4 else "#618E90", min(w/2, 2))
            self.label(R-7, y, numero(reviews), 10, font, color, 47, "right")
        self.para(L, 356, f"Per le mediane dei primi 10, sono disponibili {samples[0]} valutazioni e {samples[1]} conteggi delle recensioni. "
                  + self.t["confronto"], width, 3, 9.7, 13, MUTED)

    def visibility(self):
        t = self.t
        self.heading(418, "Google e assistenti AI", t["ambito"])
        if not 1 <= len(t["canali"]) <= 5:
            raise ValueError("Specificare da uno a cinque canali.")
        for i, (name, result, detail) in enumerate(t["canali"]):
            y = 446+i*31
            self.box(L, y-17, R-L, .6, RULE)
            self.label(L, y, name, 10, BOLD, INK, 118)
            self.label(163, y, result or "Non misurato", 10, BOLD, MUTED if not result else TEAL, 104)
            self.para(274, y-1, detail, R-274, 2, 9.4, 11.4)
        self.box(L, 599, R-L, 117, INK, 8)
        self.label(L+15, 625, t["prova"][0], 16, SERIF, MINT, R-L-30)
        self.para(L+15, 646, t["prova"][1], R-L-30, 2, 10.4, 14, "#FFFFFF")
        for i, question in enumerate(t["prova"][2:]):
            if i >= 2:
                raise ValueError("Specificare al massimo due domande.")
            self.label(L+15, 683+16*i, f"0{i+1}     {question}", 10.3, BOLD, "#FFFFFF", R-L-30)
        self.label(L, 739, "FONTI E METODO", 8.7, BOLD, TEAL)
        self.para(L, 755, t["metodo"], R-L, 3, 9.3, 12, MUTED)

    def social(self, s):
        self.frame(3, "Presenza sui social", s["sottotitolo"])
        self.heading(146, "Facebook e sito web", "Dati pubblici")
        own = s["facebook"]
        metrics = [
            (numero(own["follower"]), "Follower su Facebook"),
            (numero(own["qui"]), "Persone «state qui»"),
            (f'{s["con_link"]} / {s["pagine"]}', "Pagine con link ai social"),
        ]
        if not 0 <= s["con_link"] <= s["pagine"] or s["pagine"] < 1:
            raise ValueError("Conteggio pagine social non valido.")
        for i, (value, label) in enumerate(metrics):
            x = L + 178*i
            self.box(x, 162, 165, 65, PAPER if i < 2 else "#FFF1E6", 6)
            self.label(x+12, 193, value, 23, BOLD, TEAL if i < 2 else ORANGE, 141)
            self.label(x+12, 213, label, 10, NORMAL, INK, 141)
        self.para(L, 245, s["nota"], R-L, 2, 9.6, 12.5, MUTED)
        self.heading(290, "Follower a confronto", "Facebook")
        rows = [own, *s["concorrenti"]]
        if not 2 <= len(rows) <= 4 or any(type(r["follower"]) is not int or r["follower"] < 0 for r in rows):
            raise ValueError("Servono da due a quattro pagine con follower misurati.")
        rows.sort(key=lambda r: r["follower"], reverse=True)
        for i, r in enumerate(rows):
            y = 321 + i * 27
            if r is own:
                self.box(L, y-17, R-L, 25, "#D9F3EA", 4)
            if self.link(L+7, y, r["nome"], r["url"]) > 225:
                raise ValueError("Abbreviare il nome della pagina Facebook.")
            self.box(225, y-8, 262, 8, RULE, 3)
            if r["follower"]:
                w = 262 * r["follower"] / rows[0]["follower"]
                self.box(225, y-8, w, 8, TEAL if r is own else "#719B9A", min(3, w/2))
            self.label(R-7, y, numero(r["follower"]), 11, BOLD, INK, 54, "right")
        self.para(L, 431, s["confronto"], R-L, 2, 10, 13)
        self.box(L, 463, R-L, 77, "#FFF1E6", 6)
        self.label(L+14, 484, s["instagram"]["titolo"], 11.6, BOLD, ORANGE, R-L-28)
        self.para(L+14, 501, s["instagram"]["nota"], R-L-28, 2, 9.8, 12.5)
        x = L+14
        for label, url in s["instagram"]["fonti"]:
            x = self.link(x, 529, label, url)
        self.heading(572, "Dai social alla prenotazione", "Prossimi 30 giorni")
        if len(s["azioni"]) != 3:
            raise ValueError("Specificare tre azioni social.")
        for i, (title, body) in enumerate(s["azioni"]):
            y = 598 + i*48
            self.label(L, y, f"0{i+1}", 13, BOLD, TEAL)
            self.label(L+30, y, title, 11, BOLD, INK, R-L-30)
            self.para(L+30, y+14, body, R-L-30, 2, 9.8, 12)
        self.label(L, 743, "FONTI E METODO", 8.7, BOLD, TEAL)
        self.para(L, 758, s["metodo"], R-L, 3, 9.2, 11.5, MUTED)

    def render(self):
        self.frame(1, self.t["nome"], self.t["sottotitolo"])
        self.scores()
        self.audit()
        self.c.showPage()
        self.frame(2, "Visibilità locale", f'Ricerca di riferimento   /   «{self.m["parola"]}»')
        self.maps()
        self.visibility()
        if self.d.get("social"):
            self.c.showPage()
            self.social(self.d["social"])
        self.c.save()
        return self.buffer.getvalue()


def genera(folder):
    def leggi(nome):
        return json.loads((folder / f"{nome}.json").read_text(encoding="utf-8-sig"))

    dati, testi, mappa = leggi("dati"), leggi("grafica"), leggi("mappa")
    pdf = Report(dati, testi, mappa).render()
    out = BASE / "output" / "pdf" / f"{folder.name}-{dati['giorno']}.pdf"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(pdf)
    return out


if __name__ == "__main__":
    for name in sys.argv[1:] or sys.exit("Uso: python scripts/report.py <cartella>"):
        print(genera(BASE / "sorgenti" / name))
