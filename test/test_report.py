"""Esempio fittizio e verifiche. Uso: python -B -m unittest discover -s test -p test_report.py"""
import unittest

from scripts.report import Report, confronto, numero


def esempio():
    dati = {
        "attivita": "esempio",
        "giorno": "2026-01-01",
        "voti": {"seo": 8, "geo": 7, "aeo": 5, "controlli": {}},
    }
    mappa = {
        "parola": "albergo Desenzano",
        "giorno": dati["giorno"],
        "totale": 100,
        "risultati": [
            {"posto": i, "nome": f"Hotel {i}", "recensioni": i, "stelle": 4.5}
            for i in range(1, 11)
        ] + [{"posto": 18, "nome": "Hotel Esempio", "attivita": "esempio", "recensioni": 101}],
    }
    testi = {
        "nome": "Hotel Esempio",
        "sottotitolo": "Albergo / Desenzano",
        "autore": "Autore",
        "link": "https://example.org/",
        "seo": "La pagina indica il comune.",
        "geo": "I contatti sono leggibili.",
        "aeo": "Mancano le domande frequenti.",
        "avviso": ["Prenotazioni", "Precisare quando viene confermata una camera."],
        "campione": "10 pagine",
        "barre": [
            ["Pagine raggiungibili", 10, 10], ["Titoli distinti", 9, 10],
            ["Descrizioni", 8, 10], ["Titoli principali", 6, 10], ["Immagini descritte", 4, 8],
        ],
        "nota": "Il campione comprende la home.",
        "azioni": [
            ["Home", "Indicare gli orari."], ["Camere", "Descrivere le foto."],
            ["Contatti", "Inserire le indicazioni per il parcheggio."],
        ],
        "fonti": [["Home", "https://example.org/"]],
        "ambito": "Una ricerca",
        "confronto": "Le stelle della struttura non sono disponibili.",
        "canali": [["Google", "Fuori dai primi 10", "Ricerca locale."],
                   ["Gemini", None, "Tempo scaduto."]],
        "prova": ["Prossime verifiche", "Ripetere la ricerca dopo le modifiche.", "Dove parcheggiare?"],
        "metodo": "Campione fittizio.",
    }
    return dati, testi, mappa


class TestReport(unittest.TestCase):
    def test_pagina_social(self):
        dati, testi, mappa = esempio()
        dati["social"] = {
            "sottotitolo": "Rilevazione pubblica",
            "facebook": {"nome": "Hotel Esempio", "url": "https://example.org/hotel", "follower": 20, "qui": 15},
            "pagine": 10, "con_link": 0, "nota": "Nessun link.",
            "concorrenti": [{"nome": "Hotel Due", "url": "https://example.org/due", "follower": 45}],
            "confronto": "Due profili nello stesso comune.",
            "instagram": {"titolo": "Instagram", "nota": "Da verificare.", "fonti": []},
            "azioni": [["Titolo", "Testo"]] * 3,
            "metodo": "Solo dati pubblici.",
        }
        pdf = Report(dati, testi, mappa).render()
        self.assertEqual(pdf.count(b"/Type /Page\n"), 3)
        self.assertIn(b"https://example.org/hotel", pdf)
        dati["social"]["concorrenti"][0]["follower"] = None
        with self.assertRaisesRegex(ValueError, "follower misurati"):
            Report(dati, testi, mappa).render()

    def test_pdf(self):
        pdf = Report(*esempio()).render()
        self.assertTrue(pdf.startswith(b"%PDF-"))
        self.assertEqual(pdf.count(b"/Type /Page\n"), 2)

    def test_mediane(self):
        dati, _, mappa = esempio()
        mappa["risultati"][0]["stelle"] = None
        mappa["risultati"][0]["recensioni"] = 0
        righe, campioni = confronto(mappa, dati["attivita"])
        self.assertEqual(campioni, [9, 10])
        self.assertEqual(numero(righe[3]["recensioni"]), "5,5")
        self.assertEqual(numero(righe[4].get("stelle")), "n.d.")
        self.assertEqual(numero(0), "0")
        self.assertEqual(numero(1000), "1.000")

    def test_mappa_incompleta(self):
        dati, testi, mappa = esempio()
        del mappa["risultati"][2]
        with self.assertRaisesRegex(ValueError, "prime dieci"):
            Report(dati, testi, mappa).render()

    def test_testo_fuori_pagina(self):
        dati, testi, mappa = esempio()
        testi["nota"] = "Una nota molto lunga. " * 100
        with self.assertRaisesRegex(ValueError, "righe"):
            Report(dati, testi, mappa).render()
