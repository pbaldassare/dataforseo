# /// script
# requires-python = ">=3.9"
# dependencies = ["duckdb", "shapely"]
# ///
"""Porta nel database le attività dei comuni scelti, prese da Overture Maps.

    uv run scripts/importa.py            mostra che cosa caricherebbe
    uv run scripts/importa.py --carica   scrive nel database
    uv run scripts/importa.py --solo-social   aggiorna solo i social delle attività esistenti

Le attività già presenti vengono aggiornate; analisi, consensi e invii restano.
Per altri comuni: aggiungerli a COMUNI, allargare il RIQUADRO e cancellare dati/*.parquet.
"""
import base64, collections, json, pathlib, re, sys, urllib.error, urllib.parse, urllib.request

import duckdb, shapely

COMUNI, RIQUADRO = ["Desenzano del Garda", "Sirmione", "Peschiera del Garda", "Lonato del Garda"], "10.38,45.36,10.78,45.52"
RADICE = pathlib.Path(__file__).resolve().parent.parent
DATI = RADICE / "dati"

SETTORI = {"food_and_drink": "Ristorazione e bar", "lodging": "Alloggi", "shopping": "Negozi", "health_care": "Salute",
           "lifestyle_services": "Bellezza e benessere", "services_and_business": "Servizi e imprese",
           "travel_and_transportation": "Auto, viaggi e trasporti", "sports_and_recreation": "Sport e tempo libero",
           "arts_and_entertainment": "Arte e intrattenimento", "education": "Istruzione",
           "real_estate_service": "Immobiliare", "financial_service": "Finanza e assicurazioni", "legal_service": "Studi legali",
           "home_service": "Casa ed edilizia", "building_or_construction_service": "Casa ed edilizia"}
NON_ATTIVITA = {"geographic_entities", "community_and_government", "cultural_and_historic"}
# Portali e social: non sono il sito dell'attività.
PORTALI = re.compile(r"(^|\.)(instagram|facebook|fb|youtube|linktr|airbnb|booking|paginegialle|wikipedia|tripadvisor|bit|amzn|google|goo|gmaps|itplaces|wa|"
                     r"whatsapp|parkopedia|radicalstorage|tiktok|linkedin|t|twitter|x|vrbo|inpost|poste|thefork|treatwell|miodottore|subito|soccerbook)\.\w+$|desenzano\.brescia|(^|\.)comune\.")
# Siti nazionali: non dicono nulla sulla sede locale. L'elenco si allunga a mano.
CATENE = re.compile(r"^(stores?|negozi|shop|agenzie|locator|promozioni|landing)\.|(^|\.)(" + "|".join(map(re.escape, (RADICE / "scripts/catene.txt").read_text(encoding="utf-8").split())) + ")$")

CATEGORIE = {}
for voce in (RADICE / "scripts/categorie.txt").read_text(encoding="utf-8").replace("\n", ";").split(";"):
    if voce.strip():
        inglese, italiano = voce.strip().split("=", 1)
        CATEGORIE[inglese] = italiano.split("@") + [None] if "@" not in italiano else italiano.split("@")


def dominio(url):
    host = urllib.parse.urlparse(url if "//" in url else "http://" + url).netloc.lower().split(":")[0]
    return host[4:] if host.startswith("www.") else host


RETI = {"facebook.com", "fb.com", "instagram.com", "twitter.com", "x.com", "tiktok.com", "linkedin.com",
        "pinterest.com", "pinterest.it", "youtube.com", "threads.net", "threads.com", "linktr.ee"}


def profili_social(schede, versione):
    """Conserva i link pubblicati da Overture con la fonte, anche se la scheda è stata accorpata."""
    profili = {}
    for campo, fonte in [("socials", "socials"), ("siti", "websites")]:
        for r in schede:
            for raw in r[campo] or []:
                url = (raw or "").strip()
                if not url:
                    continue
                if campo == "siti":
                    host = dominio(url)
                    if not any(host == d or host.endswith("." + d) for d in RETI):
                        continue
                profili.setdefault(url, {"url": url, "fonte": fonte, "id": r["id"]})
    return {"versione": versione, "profili": list(profili.values())}


def sito(url, nome):
    """(indirizzo del sito, è di una catena o di un portale) oppure None."""
    d = dominio(url)
    if "." not in d or PORTALI.search(d):
        return None
    percorso = urllib.parse.urlparse(url if "//" in url else "http://" + url).path.strip("/")
    if d.endswith("wixsite.com"):
        return (d + "/" + percorso.split("/")[0]).rstrip("/"), False
    interno = percorso and not re.fullmatch(r"(it|en|de|ita|it-it|home|index\.\w+|it/home|home\.\w+)", percorso)
    lettere = re.sub(r"\W", "", d.rsplit(".", 1)[0])
    simile = any(p in lettere for p in re.findall(r"[a-z0-9]{4,}", nome.lower()))
    return d, bool(CATENE.search(d) or (interno and not simile))


def telefoni(elenco):
    puliti = ["+39" + n if not n.startswith("+") else n for n in (re.sub(r"[^\d+]", "", t).removeprefix("0039") for t in elenco) if len(n) > 5]
    mobile = [n for n in puliti if re.fullmatch(r"\+393\d{8,9}", n)]
    fisso = [n for n in puliti if n not in mobile]
    return (fisso or [None])[0], (mobile or [None])[0]


def comune(r, confini):
    """Il comune scritto nell'indirizzo; se manca o è un altro paese, quello in cui cade il punto."""
    scritto = re.sub(r"\W", "", (r["paese"] or "").lower())
    return next((c for c in COMUNI if scritto and scritto in (re.sub(r"\W", "", c.lower()), c.split()[0].lower())), None) or next((c for c in COMUNI if r["punto"].within(confini[c])), None)


def leggi():
    DATI.mkdir(exist_ok=True)
    rilascio = DATI / "places.release"
    db = duckdb.connect()
    ovest, sud, est, nord = RIQUADRO.split(",")
    for tipo, file in (("theme=places/type=place", "places"), ("theme=divisions/type=division_area", "areas")):
        if not (DATI / f"{file}.parquet").exists():
            db.execute("install httpfs; load httpfs; set s3_region = 'us-west-2'")
            ultima = db.execute(f"select max(split_part(file, '/', 5)) from glob('s3://overturemaps-us-west-2/release/*/{tipo}/*')").fetchone()[0]
            db.execute(f"""copy (select * from read_parquet('s3://overturemaps-us-west-2/release/{ultima}/{tipo}/*')
                where bbox.xmin <= {est} and bbox.xmax >= {ovest} and bbox.ymin <= {nord} and bbox.ymax >= {sud}) to ? (format parquet)""", [str(DATI / f"{file}.parquet")])
            if file == "places":
                rilascio.write_text(ultima, encoding="utf-8")
    versione = rilascio.read_text(encoding="utf-8").strip() if rilascio.exists() else None
    confini = {c: shapely.from_wkb(bytes(db.execute("select geometry from read_parquet(?) where names.primary = ? and subtype = 'locality'", [str(DATI / "areas.parquet"), c]).fetchone()[0])) for c in COMUNI}
    righe = db.execute("""select id, geometry, names.primary nome, websites siti, socials, phones telefoni, emails, confidence affidabilita, operating_status stato,
        taxonomy.hierarchy gerarchia, addresses[1].freeform indirizzo, addresses[1].locality paese, brand.names.primary marchio, sources[1].dataset fonte from read_parquet(?)""", [str(DATI / "places.parquet")])
    colonne = [c[0] for c in righe.description]
    gruppi = collections.defaultdict(list)
    for r in (dict(zip(colonne, v)) for v in righe.fetchall()):
        r["punto"] = shapely.from_wkb(bytes(r["geometry"]))
        r["comune"] = comune(r, confini)
        chiave = re.sub(r"\W|_", "", (r["nome"] or "").lower())
        if chiave and r["comune"] and r["stato"] not in ("permanently_closed", "temporarily_closed") and (r["gerarchia"] or [""])[0] not in NON_ATTIVITA:
            gruppi[r["comune"], chiave].append(r)
    # Nello stesso comune lo stesso nome compare in più schede: vince la più affidabile, le altre completano i dati mancanti.
    for schede in gruppi.values():
        schede.sort(key=lambda r: -(r["affidabilita"] or 0))
        prima, gerarchia = schede[0], next((r["gerarchia"] for r in schede if r["gerarchia"]), None)
        inglese = gerarchia[-1].replace("_", " ") if gerarchia else None
        if inglese and inglese not in CATEGORIE:
            print("da tradurre in categorie.txt:", inglese, "|", prima["nome"])
        categoria, spostato = CATEGORIE.get(inglese, (None, None))
        if categoria == "-":
            continue
        settore = spostato or (next((SETTORI[g] for g in reversed(gerarchia[:2]) if g in SETTORI), "Altro") if gerarchia else "Altro")
        indirizzo_sito = next((s for r in schede for w in r["siti"] or [] if (s := sito(w, prima["nome"]))), (None, False))
        fisso, mobile = telefoni([t for r in schede for t in r["telefoni"] or []])
        yield {"id": prima["id"], "nome": prima["nome"].strip(), "comune": prima["comune"], "settore": settore, "categoria": categoria,
               "social_overture": profili_social(schede, versione),
               "indirizzo": next((i for r in schede if (i := (r["indirizzo"] or "").strip(" ,"))), None), "telefono": fisso, "cellulare": mobile,
               "email": next((e.strip().lower() for r in schede for e in r["emails"] or [] if re.fullmatch(r"[\w.+-]+@[\w-]+(\.[\w-]+)+", e.strip()) and not PORTALI.search(e.split("@")[1].strip().lower())), None),
               "sito": indirizzo_sito[0], "catena": indirizzo_sito[1] or any(r["marchio"] for r in schede),
               "lat": round(prima["punto"].y, 6), "lon": round(prima["punto"].x, 6), "affidabilita": round(prima["affidabilita"] or 0, 2), "fonte": prima["fonte"]}


def sql(query, dati):
    """I dati viaggiano in base64: nessun testo preso da fuori può diventare un comando SQL."""
    codice = base64.b64encode(json.dumps(dati).encode()).decode()
    env = (RADICE / ".env.local").read_text(encoding="utf-8")
    ref, token = re.search(r"https://(\w+)\.supabase\.co", env)[1], re.search(r"^SUPABASE_ACCESS_TOKEN=(\S+)", env, re.M)
    if not token:
        sys.exit("Manca SUPABASE_ACCESS_TOKEN in .env.local: vedi README, Installazione.")
    corpo = json.dumps({"query": query.replace(":dati", f"convert_from(decode('{codice}', 'base64'), 'utf8')::jsonb")}).encode()
    richiesta = urllib.request.Request(f"https://api.supabase.com/v1/projects/{ref}/database/query", corpo, {"Authorization": f"Bearer {token[1]}", "Content-Type": "application/json"})
    try:
        urllib.request.urlopen(richiesta, timeout=300).close()
    except urllib.error.HTTPError as e:
        sys.exit(f"Supabase {e.code}: {e.read().decode()}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    righe = list(leggi())
    print(len(righe), "attività;", sum(bool(r["sito"]) for r in righe), "con sito;", sum(r["catena"] for r in righe), "di catene o portali;", sum(bool(r["cellulare"]) for r in righe), "con cellulare;", sum(bool(r["email"]) for r in righe), "con email")
    for campo in ("comune", "settore"):
        print(*(f"{n:5} {nome}" for nome, n in collections.Counter(r[campo] for r in righe).most_common()), sep="\n")
    print(sum(bool(r["social_overture"]["profili"]) for r in righe), "attività con profili social da Overture")
    if "--solo-social" in sys.argv:
        for i in range(0, len(righe), 400):
            blocco = [{c: r[c] for c in ("id", "comune", "social_overture")} for r in righe[i:i + 400]]
            sql("""update dataforseo.attivita a set social_overture = s.social_overture
                   from jsonb_to_recordset(:dati) as s(id text, comune text, social_overture jsonb)
                   where a.id = s.id and a.comune = s.comune and a.social_overture is distinct from s.social_overture""", blocco)
            print("controllate", i + len(blocco))
    elif "--carica" in sys.argv:
        campi = [c for c in righe[0] if c != "id"]
        for i in range(0, len(righe), 700):
            sql("insert into dataforseo.attivita select * from jsonb_populate_recordset(null::dataforseo.attivita, :dati) on conflict (id) do update set "
                + ", ".join(f"{c} = excluded.{c}" for c in campi if c != "sito") + ", sito = coalesce(excluded.sito, attivita.sito)", righe[i:i + 700])
            print("caricate", min(i + 700, len(righe)))
