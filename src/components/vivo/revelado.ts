import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import type { ExpressionSpecification, GeoJSONSource, Map as MapaMapLibre } from "maplibre-gl";
import type { ResultadoAnalisis } from "@/lib/types";
import type { ResultadoParcial } from "./useAnalisisEnVivo";
import { COLOR_MEDALLA } from "@/components/mapa/medallas";

/**
 * Animación del análisis en vivo, sobre el mapa de MapaZonas. Todo lo que se anima es el ranking
 * real que llegó del motor (evento `ranking`), no una simulación:
 * 1. Las zonas analizadas aparecen en ondas desde el centro de la búsqueda hacia afuera.
 * 2. Las vetadas por el Plan Regulador destellan en rojo y se apagan.
 * 3. Las 3 del top se elevan en 3D, más alto cuanto mejor puntaje.
 * Con `prefers-reduced-motion` salta directo al estado final, sin mover la cámara.
 */

type Tipo = "candidata" | "descartada" | "top";
interface Props {
  id: string;
  tipo: Tipo;
  onda: number; // 0 = centro de la búsqueda, 1 = la zona más lejana
  puntaje: number;
  puesto: number;
}

const FUENTE = "revelado";
const CAPAS = ["revelado-relleno", "revelado-borde", "revelado-3d"] as const;
const COLOR: Record<Tipo, string> = { candidata: "#38bdf8", descartada: "#ef4444", top: "#f97316" };
const COLOR_PUESTO = COLOR_MEDALLA;

const DUR_ONDAS = 1700;
const DUR_VETO = 800;
const DUR_ALZA = 1300;
const METROS_POR_PUNTO = 7;
/** Desde que parte el revelado hasta que las columnas del top quedan arriba. */
export const MS_HASTA_ALZA = DUR_ONDAS + DUR_VETO * 0.6 + DUR_ALZA;

function centroDe(parcial: ResultadoParcial): [number, number] {
  const u = (parcial.perfil as { ubicacion?: { lat: number; lng: number } }).ubicacion;
  if (u) return [u.lng, u.lat];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const z of parcial.zonas) {
    const [x, y] = z.centroide;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return Number.isFinite(minX) ? [(minX + maxX) / 2, (minY + maxY) / 2] : [-70.61, -33.43];
}

function coleccion(parcial: ResultadoParcial, centro: [number, number]): FeatureCollection<Polygon | MultiPolygon, Props> {
  // Solo zonas elegibles por el Plan Regulador: las descartadas y ambiguas no aparecen ni destellan.
  const elegibles = parcial.todas.filter((z) => z.normativa.permitido === true);
  const puesto = new Map(parcial.top.filter((z) => z.normativa.permitido === true).slice(0, 3).map((z, i) => [z.zona, i + 1]));
  const puntaje = new Map(elegibles.map((z) => [z.zona, z.puntajeFinal]));
  const descartadas = new Set<string>();
  const distancia = (c: [number, number]) => Math.hypot((c[0] - centro[0]) * Math.cos((centro[1] * Math.PI) / 180), c[1] - centro[1]);
  const maxD = Math.max(1e-9, ...parcial.zonas.map((z) => distancia(z.centroide)));
  const features: Feature<Polygon | MultiPolygon, Props>[] = parcial.zonas.filter((z) => puntaje.has(z.id)).map((z) => ({
    type: "Feature",
    geometry: z.geometria,
    properties: {
      id: z.id,
      tipo: puesto.has(z.id) ? "top" : descartadas.has(z.id) ? "descartada" : "candidata",
      onda: distancia(z.centroide) / maxD,
      puntaje: puntaje.get(z.id) ?? 0,
      puesto: puesto.get(z.id) ?? 0,
    },
  }));
  return { type: "FeatureCollection", features };
}

const facil = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
export const rebote = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  const c1 = 1.4;
  return 1 + (c1 + 1) * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

/** Opacidad del relleno: la onda va descubriendo zonas; las vetadas destellan (`veto` 0→1) y se apagan. */
function opacidadRelleno(onda: number, veto: number): ExpressionSpecification {
  const destello = veto < 0.5 ? 0.55 + veto * 0.8 : 0.95 - (veto - 0.5) * 1.6; // sube a 0,95 y baja a 0,15
  return [
    "case",
    [">", ["get", "onda"], onda],
    0,
    ["==", ["get", "tipo"], "descartada"],
    veto > 0 ? destello : 0.55,
    ["==", ["get", "tipo"], "top"],
    0.85,
    0.38,
  ];
}

/**
 * Corre `iniciar` cuando el estilo del mapa acepta capas nuevas (justo después de un setData o de
 * cargar el estilo, MapLibre lanza «Style is not done loading»). Devuelve la limpieza.
 */
function cuandoListo(mapa: MapaMapLibre, iniciar: () => () => void): () => void {
  let limpiar: (() => void) | null = null;
  let cancelado = false;
  const correr = () => {
    if (cancelado) return;
    try {
      limpiar = iniciar();
    } catch {
      // El estilo cambió entre el chequeo y la llamada: se reintenta en el próximo cuadro.
      requestAnimationFrame(intentar);
    }
  };
  const intentar = () => {
    if (cancelado) return;
    if (mapa.isStyleLoaded()) correr();
    else mapa.once("idle", intentar);
  };
  intentar();
  return () => {
    cancelado = true;
    mapa.off("idle", intentar);
    limpiar?.();
  };
}

/** Inicia la animación; devuelve la limpieza (quita capas y endereza la cámara). */
export function animarRevelado(mapa: MapaMapLibre, parcial: ResultadoParcial, opciones: { reducido: boolean }): () => void {
  return cuandoListo(mapa, () => iniciarRevelado(mapa, parcial, opciones));
}

function iniciarRevelado(mapa: MapaMapLibre, parcial: ResultadoParcial, { reducido }: { reducido: boolean }): () => void {
  const centro = centroDe(parcial);
  limpiarCapas(mapa);
  mapa.addSource(FUENTE, { type: "geojson", data: coleccion(parcial, centro) });
  mapa.addLayer({
    id: "revelado-relleno",
    type: "fill",
    source: FUENTE,
    paint: {
      "fill-color": [
        "match",
        ["get", "tipo"],
        "top",
        ["match", ["get", "puesto"], 1, COLOR_PUESTO[0], 2, COLOR_PUESTO[1], COLOR_PUESTO[2]],
        "descartada",
        COLOR.descartada,
        COLOR.candidata,
      ],
      "fill-opacity": 0,
    },
  });
  mapa.addLayer({
    id: "revelado-borde",
    type: "line",
    source: FUENTE,
    paint: { "line-color": "#ffffff", "line-width": 0.6, "line-opacity": 0 },
  });
  mapa.addLayer({
    id: "revelado-3d",
    type: "fill-extrusion",
    source: FUENTE,
    filter: ["==", ["get", "tipo"], "top"],
    paint: {
      "fill-extrusion-color": ["match", ["get", "puesto"], 1, COLOR_PUESTO[0], 2, COLOR_PUESTO[1], COLOR_PUESTO[2]],
      "fill-extrusion-height": 0,
      "fill-extrusion-base": 0,
      "fill-extrusion-opacity": 0.92,
      "fill-extrusion-vertical-gradient": true,
    },
  });

  const pintar = (onda: number, veto: number, alza: number) => {
    mapa.setPaintProperty("revelado-relleno", "fill-opacity", opacidadRelleno(onda, veto));
    mapa.setPaintProperty("revelado-borde", "line-opacity", ["case", [">", ["get", "onda"], onda], 0, 0.55]);
    mapa.setPaintProperty("revelado-3d", "fill-extrusion-height", ["*", ["get", "puntaje"], METROS_POR_PUNTO * alza]);
  };

  if (reducido) {
    pintar(1, 1, 1);
    return () => limpiar(mapa, false);
  }

  mapa.flyTo({ center: centro, zoom: Math.max(12.2, Math.min(mapa.getZoom(), 13.4)), pitch: 0, bearing: 0, duration: 900, essential: true });
  const inicio = performance.now();
  let cuadro = 0;
  let inclinado = false;
  const paso = (ahora: number) => {
    const t = ahora - inicio;
    const onda = facil(t / DUR_ONDAS);
    const veto = Math.min(1, Math.max(0, (t - DUR_ONDAS) / DUR_VETO));
    const alza = rebote((t - DUR_ONDAS - DUR_VETO * 0.6) / DUR_ALZA);
    pintar(onda, veto, Math.max(0, alza));
    if (!inclinado && t > DUR_ONDAS + DUR_VETO * 0.6) {
      inclinado = true;
      const primera = parcial.zonas.find((z) => z.id === parcial.top[0]?.zona);
      mapa.easeTo({ pitch: 52, bearing: -18, ...(primera ? { center: primera.centroide } : {}), duration: DUR_ALZA, essential: true });
    }
    if (t < DUR_ONDAS + DUR_VETO + DUR_ALZA) cuadro = requestAnimationFrame(paso);
  };
  cuadro = requestAnimationFrame(paso);
  return () => {
    cancelAnimationFrame(cuadro);
    limpiar(mapa, true);
  };
}

function limpiarCapas(mapa: MapaMapLibre) {
  for (const capa of CAPAS) if (mapa.getLayer(capa)) mapa.removeLayer(capa);
  if (mapa.getSource(FUENTE)) mapa.removeSource(FUENTE);
}

function limpiar(mapa: MapaMapLibre, enderezar: boolean) {
  // El mapa pudo haberse destruido antes que esta limpieza.
  if (!mapa.getStyle()) return;
  limpiarCapas(mapa);
  if (enderezar && (mapa.getPitch() !== 0 || mapa.getBearing() !== 0)) mapa.easeTo({ pitch: 0, bearing: 0, duration: 700 });
}

/**
 * Arco entre tu preferencia y la mejor zona del motor, con un trazo que avanza. Devuelve la limpieza.
 */
export function dibujarComparacion(mapa: MapaMapLibre, resultado: ResultadoAnalisis, opciones: { reducido: boolean }): () => void {
  return cuandoListo(mapa, () => iniciarComparacion(mapa, resultado, opciones));
}

function iniciarComparacion(mapa: MapaMapLibre, resultado: ResultadoAnalisis, { reducido }: { reducido: boolean }): () => void {
  const c = resultado.comparacion;
  const desde = c?.preferencia.mejor && resultado.zonas.find((z) => z.id === c.preferencia.mejor!.zona)?.centroide;
  const hasta = c && resultado.zonas.find((z) => z.id === c.motor.mejor.zona)?.centroide;
  if (!desde || !hasta) return () => {};
  // Curva cuadrática con el punto de control desplazado en perpendicular: se lee como «salto».
  const [x0, y0] = desde;
  const [x1, y1] = hasta;
  const mx = (x0 + x1) / 2 - (y1 - y0) * 0.25;
  const my = (y0 + y1) / 2 + (x1 - x0) * 0.25;
  const puntos: [number, number][] = Array.from({ length: 48 }, (_, i) => {
    const t = i / 47;
    return [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * mx + t ** 2 * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * my + t ** 2 * y1];
  });
  const id = "comparacion-arco";
  const quitar = () => {
    if (!mapa.getStyle()) return;
    for (const capa of [id, `${id}-halo`]) if (mapa.getLayer(capa)) mapa.removeLayer(capa);
    if (mapa.getSource(id)) mapa.removeSource(id);
  };
  quitar();
  const linea = (n: number): Feature => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: puntos.slice(0, Math.max(2, n)) } });
  mapa.addSource(id, { type: "geojson", data: linea(reducido ? puntos.length : 2) });
  mapa.addLayer({ id: `${id}-halo`, type: "line", source: id, layout: { "line-cap": "round" }, paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.8 } });
  mapa.addLayer({ id, type: "line", source: id, layout: { "line-cap": "round" }, paint: { "line-color": "#0f766e", "line-width": 3.5, "line-dasharray": [1.5, 1.2] } });
  if (reducido) return quitar;
  const inicio = performance.now();
  let cuadro = 0;
  const paso = (ahora: number) => {
    const t = facil((ahora - inicio) / 1100);
    (mapa.getSource(id) as GeoJSONSource | undefined)?.setData(linea(Math.round(t * puntos.length)));
    if (t < 1) cuadro = requestAnimationFrame(paso);
  };
  cuadro = requestAnimationFrame(paso);
  return () => {
    cancelAnimationFrame(cuadro);
    quitar();
  };
}
