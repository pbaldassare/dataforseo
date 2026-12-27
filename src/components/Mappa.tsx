import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl, { type GeoJSONSource } from "maplibre-gl";
import type { Point } from "geojson";
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import type { Attivita } from "../lib/api.ts";
import { maiuscola } from "../lib/formato.ts";

const punti = (righe: Attivita[]) => ({
  type: "FeatureCollection" as const,
  features: righe.map((a) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [a.lon, a.lat] }, properties: { id: a.id, nome: a.nome, sotto: maiuscola(a.categoria ?? a.settore) } })),
});

const confini = (righe: Attivita[]) => righe.reduce((c, a) => c.extend([a.lon, a.lat]), new maplibregl.LngLatBounds());
const MARGINI = { padding: 40, maxZoom: 15 };

/** Le attività filtrate sulla mappa, raggruppate quando sono vicine. */
export default function Mappa({ righe, da }: { righe: Attivita[]; da: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const mappa = useRef<maplibregl.Map>();
  const ultime = useRef(righe);
  ultime.current = righe;
  const naviga = useNavigate();

  useEffect(() => {
    const m = new maplibregl.Map({ container: ref.current!, style: "https://tiles.openfreemap.org/styles/positron", bounds: confini(righe), fitBoundsOptions: MARGINI, locale: { "NavigationControl.ZoomIn": "Avvicina", "NavigationControl.ZoomOut": "Allontana", "Popup.Close": "Chiudi" } });
    mappa.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    m.on("load", () => {
      m.addSource("a", { type: "geojson", data: punti(ultime.current), cluster: true, clusterRadius: 44, clusterMaxZoom: 16 });
      const colore = "#2563eb";
      m.addLayer({ id: "gruppi", type: "circle", source: "a", filter: ["has", "point_count"], paint: { "circle-color": colore, "circle-radius": ["step", ["get", "point_count"], 14, 25, 19, 150, 25], "circle-stroke-width": 2, "circle-stroke-color": "#fff" } });
      m.addLayer({ id: "numeri", type: "symbol", source: "a", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12 }, paint: { "text-color": "#fff" } });
      m.addLayer({ id: "singole", type: "circle", source: "a", filter: ["!", ["has", "point_count"]], paint: { "circle-color": colore, "circle-radius": 6, "circle-stroke-width": 2, "circle-stroke-color": "#fff" } });
      m.on("click", "gruppi", async (e) => {
        const f = e.features![0], zoom = await m.getSource<GeoJSONSource>("a")!.getClusterExpansionZoom(f.properties.cluster_id);
        m.easeTo({ center: (f.geometry as Point).coordinates as [number, number], zoom });
      });
      m.on("click", "singole", (e) => {
        const f = e.features![0], box = document.createElement("div"), link = document.createElement("a"), sotto = document.createElement("p");
        link.href = `/attivita/${encodeURIComponent(f.properties.id)}`;
        link.className = "link text-[14px]";
        link.textContent = f.properties.nome;
        link.onclick = (x) => {
          x.preventDefault();
          naviga(link.getAttribute("href")!, { state: { da } });
        };
        sotto.className = "text-[12px] text-muted-foreground";
        sotto.textContent = f.properties.sotto;
        box.append(link, sotto);
        new maplibregl.Popup({ offset: 10 }).setLngLat((f.geometry as Point).coordinates as [number, number]).setDOMContent(box).addTo(m);
      });
      for (const id of ["gruppi", "singole"]) {
        m.on("mouseenter", id, () => (m.getCanvas().style.cursor = "pointer"));
        m.on("mouseleave", id, () => (m.getCanvas().style.cursor = ""));
      }
    });
    return () => m.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    mappa.current?.getSource<GeoJSONSource>("a")?.setData(punti(righe));
    mappa.current?.fitBounds(confini(righe), MARGINI);
  }, [righe]);

  return (
    <>
      <div ref={ref} role="region" aria-label={`Mappa con ${righe.length} attività`} className="riquadro h-[65dvh] min-h-96 overflow-hidden font-sans" />
      <p className="mt-2 text-[12px] text-muted-foreground">Le stesse attività si leggono anche nell'elenco, con tutti i dettagli.</p>
    </>
  );
}
