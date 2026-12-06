"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import {
  Map as MapaMapLibre,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
  type LngLatBoundsLike,
} from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatearNumero } from "@/components/porque/formato";
import { ETIQUETA_FACTOR, FACTORES } from "@/lib/factores";
import { COMUNAS_PREDETERMINADAS, comunaDeZona, esComunaVerificada } from "@/lib/comunas";
import type { FactorId, ResultadoAnalisis } from "@/lib/types";
import type { EstadoVeto, FaseVeto } from "@/components/veto/SecuenciaVeto";
import { animarRevelado, dibujarComparacion } from "@/components/vivo/revelado";
import type { ResultadoParcial } from "@/components/vivo/useAnalisisEnVivo";
import { colorPara, crearEscala, PALETA_PUNTAJE } from "./escala";
import { LeyendaMapa } from "./LeyendaMapa";
import estilos from "./MapaZonas.module.css";
import type { PasoPintura } from "./usePinturaFactores";

/** Propiedades de cada contorno de data/comunas-contorno.json. */
export interface ContornoComuna {
  comuna: string;
  nombre: string;
}

export interface MapaZonasProps {
  /** Contorno de cada comuna cargada: el mapa parte mostrando toda la región. */
  contornos?: FeatureCollection<Polygon | MultiPolygon, ContornoComuna>;
  resultado: ResultadoAnalisis | null;
  seleccion: string | null;
  onSeleccionar: (zona: string) => void;
  cargando?: boolean;
  veto?: EstadoVeto | null;
  /** Departamento que se está pintando (null = color final por puntajeFinal). */
  pintura?: PasoPintura | null;
  onSaltarPintura?: () => void;
  /** Ranking que llegó en vivo (antes de los textos): el mapa arma el top con ondas y el alza 3D. */
  revelado?: ResultadoParcial | null;
  /** Análisis en vivo en curso: la barra de etapas reemplaza al aviso y al spinner del mapa. */
  enVivo?: boolean;
}

type PercentilesZona = { [K in `p_${FactorId}`]: number };

interface PropiedadesZona extends PercentilesZona {
  id: string;
  nombre: string;
  tipo: "rankeada" | "descartada";
  color: string;
  puesto: number;
  ambigua: boolean;
  puntaje: number;
}

interface Marca {
  id: string;
  centroide: [number, number];
  tipo: "top" | "descartada";
  etiqueta: string;
  nombre: string;
}

type Coleccion = FeatureCollection<Polygon | MultiPolygon, PropiedadesZona>;
type Filtro = Parameters<MapaMapLibre["setFilter"]>[1];

setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

const CENTRO_POR_DEFECTO: [number, number] = [-70.6483, -33.4569];
const RAYADO = "rayado-descartada";
const MARCAS_DESCARTADAS = 3;
const CAPAS_CLIC = ["zonas-relleno", "descartadas-relleno"];
/**
 * Capas del estado final y su opacidad de siempre. Mientras el mapa se pinta por departamento quedan en 0
 * (incluida la selección: delataría la #1). Se usa la opacidad y no `visibility` ni un `fill-color` nuevo
 * porque esos cambios obligan a MapLibre a volver a teselar las 1.523 zonas; la opacidad no.
 */
const OPACIDAD_FINAL: [capa: string, propiedad: "fill-opacity" | "line-opacity", valor: number][] = [
  ["zonas-relleno", "fill-opacity", 0.68],
  ["descartadas-base", "fill-opacity", 0.45],
  ["descartadas-relleno", "fill-opacity", 1],
  ["zonas-borde", "line-opacity", 1],
  ["ambiguas-borde", "line-opacity", 1],
  ["descartadas-borde", "line-opacity", 1],
  ["seleccion-halo", "line-opacity", 1],
  ["seleccion-borde", "line-opacity", 1],
];
const OPACIDAD_PINTURA = 0.8;

/** Percentil 0-100 de cada factor como propiedad plana (MapLibre no lee objetos anidados en las propiedades). */
function percentiles(puntajes: Partial<Record<FactorId, number>> | undefined): PercentilesZona {
  return Object.fromEntries(FACTORES.map((f) => [`p_${f}`, puntajes?.[f] ?? 0])) as PercentilesZona;
}

/** Color por percentil del factor, con la misma paleta del puntaje final (0 → 100). */
function colorPorFactor(factor: FactorId): ExpressionSpecification {
  const paradas = PALETA_PUNTAJE.flatMap((color, i) => [(i * 100) / (PALETA_PUNTAJE.length - 1), color]);
  return ["interpolate", ["linear"], ["coalesce", ["get", `p_${factor}`], 0], ...paradas] as ExpressionSpecification;
}

/** Pintura de la zona del veto en cada fase: dorada cuando «habría ganado», roja cuando la norma la apaga. */
const PINTURA_VETO: Record<FaseVeto, { relleno: string; opacidad: number; linea: string; ancho: number; difuso: number }> = {
  brillo: { relleno: "#facc15", opacidad: 0.75, linea: "#f59e0b", ancho: 12, difuso: 5 },
  veto: { relleno: "#dc2626", opacidad: 0.72, linea: "#dc2626", ancho: 8, difuso: 3 },
  final: { relleno: "#dc2626", opacidad: 0.5, linea: "#dc2626", ancho: 5, difuso: 1 },
};

function limitesDe(geometrias: (Polygon | MultiPolygon)[]): LngLatBoundsLike | null {
  let oeste = Infinity;
  let sur = Infinity;
  let este = -Infinity;
  let norte = -Infinity;
  const visitar = (p: Position) => {
    const [lng, lat] = p;
    if (lng === undefined || lat === undefined) return;
    oeste = Math.min(oeste, lng);
    este = Math.max(este, lng);
    sur = Math.min(sur, lat);
    norte = Math.max(norte, lat);
  };
  for (const g of geometrias) {
    if (g.type === "Polygon") g.coordinates.forEach((anillo) => anillo.forEach(visitar));
    else g.coordinates.forEach((poligono) => poligono.forEach((anillo) => anillo.forEach(visitar)));
  }
  if (!Number.isFinite(oeste)) return null;
  return [
    [oeste, sur],
    [este, norte],
  ];
}

/**
 * Margen para encuadrar el mapa: además de 48 px, lo que tapan los rieles de vidrio
 * (data-riel) por cada lado, para que las zonas queden en el espacio libre.
 */
function margenEncuadre(contenedor: HTMLElement | null) {
  const margen = { top: 48, bottom: 72, left: 48, right: 48 };
  if (!contenedor) return margen;
  const mapa = contenedor.getBoundingClientRect();
  for (const riel of document.querySelectorAll<HTMLElement>("[data-riel]")) {
    const r = riel.getBoundingClientRect();
    const solapa = r.bottom > mapa.top && r.top < mapa.bottom && r.right > mapa.left && r.left < mapa.right;
    if (!solapa || getComputedStyle(riel).position !== "absolute") continue;
    if (riel.dataset.riel === "izq") margen.left = Math.max(margen.left, r.right - mapa.left + 32);
    else margen.right = Math.max(margen.right, mapa.right - r.left + 32);
  }
  return margen;
}

function crearRayado() {
  const lado = 16;
  const datos = new Uint8Array(lado * lado * 4);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const i = (y * lado + x) * 4;
      if ((x + y) % 8 < 3) {
        datos[i] = 220;
        datos[i + 1] = 38;
        datos[i + 2] = 38;
        datos[i + 3] = 235;
      }
    }
  }
  return { width: lado, height: lado, data: datos };
}

function construirCapa(resultado: ResultadoAnalisis | null) {
  const vacia: Coleccion = { type: "FeatureCollection", features: [] };
  if (!resultado) return { coleccion: vacia, escala: [], marcas: [] as Marca[], hayAmbiguas: false };
  const porId = new Map(resultado.zonas.map((z) => [z.id, z]));

  const escala = crearEscala(resultado.todas.map((z) => z.puntajeFinal));
  const puestos = new Map(resultado.top.map((z, i) => [z.zona, i + 1]));
  const features: Feature<Polygon | MultiPolygon, PropiedadesZona>[] = [];
  const marcas: Marca[] = [];

  for (const rankeada of resultado.todas) {
    const zona = porId.get(rankeada.zona);
    if (!zona) continue;
    const puesto = puestos.get(rankeada.zona) ?? 0;
    const nombre = zona.nombre ?? zona.id;
    features.push({
      type: "Feature",
      geometry: zona.geometria,
      properties: {
        id: zona.id,
        nombre,
        tipo: "rankeada",
        color: colorPara(rankeada.puntajeFinal, escala),
        puesto,
        ambigua: rankeada.normativa.permitido === "ambiguo",
        puntaje: rankeada.puntajeFinal,
        ...percentiles(rankeada.puntajes),
      },
    });
    if (puesto > 0)
      marcas.push({ id: zona.id, centroide: zona.centroide, tipo: "top", etiqueta: String(puesto), nombre });
  }

  for (const [i, descartada] of resultado.descartadas.entries()) {
    const zona = porId.get(descartada.zona);
    if (!zona) continue;
    const nombre = zona.nombre ?? zona.id;
    features.push({
      type: "Feature",
      geometry: zona.geometria,
      properties: {
        id: zona.id,
        nombre,
        tipo: "descartada",
        color: "#9ca3af",
        puesto: 0,
        ambigua: descartada.normativa.permitido === "ambiguo",
        puntaje: descartada.puntajeSinFiltro,
        ...percentiles(descartada.puntajes),
      },
    });
    // Solo las descartadas que más habrían puntuado llevan cruz; el resto se ve por su rayado.
    if (i < MARCAS_DESCARTADAS)
      marcas.push({ id: zona.id, centroide: zona.centroide, tipo: "descartada", etiqueta: "", nombre });
  }

  return {
    coleccion: { type: "FeatureCollection", features } satisfies Coleccion,
    escala,
    marcas,
    hayAmbiguas: features.some((f) => f.properties.ambigua),
  };
}

export default function MapaZonas({
  contornos,
  resultado,
  seleccion,
  onSeleccionar,
  cargando,
  veto = null,
  pintura = null,
  onSaltarPintura,
  revelado = null,
  enVivo = false,
}: MapaZonasProps) {
  const contenedorRef = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<MapaMapLibre | null>(null);
  const seleccionarRef = useRef(onSeleccionar);
  const saltarPinturaRef = useRef(onSaltarPintura);
  const elementosMarcaRef = useRef(new Map<string, HTMLElement>());
  const contornosRef = useRef(contornos);
  const limitesRegionRef = useRef<LngLatBoundsLike | null>(null);
  const etiquetasComunaRef = useRef<HTMLElement[]>([]);
  const limitesResultadoRef = useRef<LngLatBoundsLike | null>(null);
  const faseVetoAnteriorRef = useRef<FaseVeto | null>(null);
  const [listo, setListo] = useState(false);
  // Entrada: primero se enciende todo Santiago y después quedan marcadas las comunas verificadas.
  const [entradaLista, setEntradaLista] = useState(false);
  const entradaListaRef = useRef(false);
  const comunaActivaRef = useRef<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);

  useEffect(() => {
    seleccionarRef.current = onSeleccionar;
  }, [onSeleccionar]);

  useEffect(() => {
    saltarPinturaRef.current = onSaltarPintura;
  }, [onSaltarPintura]);

  const { coleccion, escala, marcas, hayAmbiguas } = useMemo(() => construirCapa(resultado), [resultado]);
  const cobertura = useMemo(() => {
    const ids = (contornos?.features ?? []).map((f) => f.properties.comuna);
    const verificadas = ids.filter(esComunaVerificada).length;
    return { verificadas, pendientes: ids.length - verificadas };
  }, [contornos]);

  useEffect(() => {
    const contenedor = contenedorRef.current;
    if (!contenedor) return;
    const comunas = contornosRef.current?.features ?? [];
    const limites = comunas.length > 0 ? limitesDe(comunas.map((f) => f.geometry)) : null;
    limitesRegionRef.current = limites;
    const reducido = movimientoReducido();
    let temporizadorEntrada: ReturnType<typeof setTimeout> | undefined;
    const mapa = new MapaMapLibre({
      container: contenedor,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            maxzoom: 19,
            attribution:
              '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">Colaboradores de OpenStreetMap</a>',
          },
        },
        layers: [{ id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.65 } }],
      },
      ...(limites ? { bounds: limites, fitBoundsOptions: { padding: margenEncuadre(contenedor) } } : { center: CENTRO_POR_DEFECTO, zoom: 12 }),
      attributionControl: { compact: false },
      locale: {
        "NavigationControl.ZoomIn": "Acercar",
        "NavigationControl.ZoomOut": "Alejar",
        "AttributionControl.ToggleAttribution": "Mostrar atribución",
      },
    });
    mapa.addControl(new NavigationControl({ showCompass: false }), "top-right");

    // Entrada: la cámara parte un poco más lejos y se acerca a la región mientras aparecen las comunas.
    const camara = limites ? mapa.cameraForBounds(limites, { padding: margenEncuadre(contenedor) }) : undefined;
    if (camara && !reducido) {
      mapa.jumpTo({ center: camara.center, zoom: (camara.zoom ?? 11) - 0.9 });
      mapa.once("load", () => mapa.easeTo({ center: camara.center, zoom: camara.zoom, duration: 1800, easing: suave }));
    }

    mapa.on("load", () => {
      mapa.addImage(RAYADO, crearRayado());
      if (comunas.length > 0) {
        mapa.addSource("comunas", { type: "geojson", data: { type: "FeatureCollection", features: comunas } });
        // Una capa por comuna, para que se enciendan en ola desde el centro de la región (cada una con su
        // retardo de transición). La ola completa dura ~1,6 s aunque haya muchas comunas.
        const paso = Math.min(220, 1600 / comunas.length);
        const rango = rangoDesdeElCentro(comunas);
        comunas.forEach((f, i) => {
          const filtro: ExpressionSpecification = ["==", ["get", "comuna"], f.properties.comuna];
          const id = f.properties.comuna;
          const transicion = { duration: reducido ? 0 : 700, delay: reducido ? 0 : 250 + rango[i] * paso };
          mapa.addLayer({
            id: `comuna-relleno-${f.properties.comuna}`,
            type: "fill",
            source: "comunas",
            filter: filtro,
            paint: {
              "fill-color": AZUL_COMUNA,
              "fill-opacity": 0,
              "fill-opacity-transition": transicion,
              "fill-color-transition": transicion,
            },
          });
          mapa.addLayer({
            id: `comuna-borde-${f.properties.comuna}`,
            type: "line",
            source: "comunas",
            filter: filtro,
            paint: {
              "line-color": AZUL_COMUNA,
              "line-width": esPrincipal(id) ? 2.5 : esComunaVerificada(id) ? 2 : 1.2,
              "line-opacity": 0,
              "line-opacity-transition": transicion,
              "line-color-transition": transicion,
              "line-dasharray": [3, 2],
            },
          });
        });
        etiquetasComunaRef.current = comunas.map((f, i) => {
          const etiqueta = document.createElement("div");
          etiqueta.className = esPrincipal(f.properties.comuna)
            ? estilos.etiquetaComuna
            : `${estilos.etiquetaComuna} ${estilos.etiquetaMenor}`;
          etiqueta.textContent = f.properties.nombre;
          etiqueta.dataset.comuna = f.properties.comuna;
          etiqueta.style.animationDelay = `${reducido ? 0 : 450 + rango[i] * paso}ms`;
          new Marker({ element: etiqueta }).setLngLat(centroDe(f.geometry)).addTo(mapa);
          return etiqueta;
        });
        // Con muchas comunas los nombres chocan: se ocultan los que tapan a otro (las principales van primero).
        const ordenarEtiquetas = () => evitarChoques(etiquetasComunaRef.current);
        requestAnimationFrame(ordenarEtiquetas);
        mapa.on("moveend", ordenarEtiquetas);

        // Al final de la ola, las comunas sin normativa verificada se apagan a gris: se ven, pero UBI no busca ahí.
        const terminarEntrada = () => {
          for (const f of comunas) {
            const id = f.properties.comuna;
            const suave = { duration: reducido ? 0 : 900, delay: 0 };
            mapa.setPaintProperty(`comuna-borde-${id}`, "line-opacity-transition", suave);
            mapa.setPaintProperty(`comuna-borde-${id}`, "line-color-transition", suave);
            mapa.setPaintProperty(`comuna-relleno-${id}`, "fill-opacity-transition", suave);
            mapa.setPaintProperty(`comuna-relleno-${id}`, "fill-color-transition", suave);
          }
          for (const etiqueta of etiquetasComunaRef.current) {
            etiqueta.classList.toggle(estilos.etiquetaPendiente, !esComunaVerificada(etiqueta.dataset.comuna ?? ""));
          }
          entradaListaRef.current = true;
          setEntradaLista(true);
          resaltarComuna(mapa, comunas, comunaActivaRef.current);
        };
        if (reducido) {
          terminarEntrada();
        } else {
          for (const f of comunas) {
            mapa.setPaintProperty(`comuna-borde-${f.properties.comuna}`, "line-opacity", 0.8);
            mapa.setPaintProperty(`comuna-relleno-${f.properties.comuna}`, "fill-opacity", 0.1);
          }
          temporizadorEntrada = setTimeout(terminarEntrada, 250 + comunas.length * paso + 1100);
        }
      }
      mapa.addSource("zonas", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      mapa.addLayer({
        id: "zonas-relleno",
        type: "fill",
        source: "zonas",
        filter: ["==", ["get", "tipo"], "rankeada"],
        paint: { "fill-color": ["get", "color"], "fill-opacity": 0.68 },
      });
      mapa.addLayer({
        id: "descartadas-base",
        type: "fill",
        source: "zonas",
        filter: ["==", ["get", "tipo"], "descartada"],
        paint: { "fill-color": "#9ca3af", "fill-opacity": 0.45 },
      });
      mapa.addLayer({
        id: "descartadas-relleno",
        type: "fill",
        source: "zonas",
        filter: ["==", ["get", "tipo"], "descartada"],
        paint: { "fill-pattern": RAYADO },
      });
      mapa.addLayer({
        id: "zonas-borde",
        type: "line",
        source: "zonas",
        filter: ["==", ["get", "tipo"], "rankeada"],
        paint: {
          "line-color": ["case", [">", ["get", "puesto"], 0], "#0f172a", "#ffffff"],
          "line-width": ["case", [">", ["get", "puesto"], 0], 2.5, 1.2],
        },
      });
      mapa.addLayer({
        id: "ambiguas-borde",
        type: "line",
        source: "zonas",
        filter: ["==", ["get", "ambigua"], true],
        paint: { "line-color": "#b45309", "line-width": 3, "line-dasharray": [2, 1.5] },
      });
      mapa.addLayer({
        id: "descartadas-borde",
        type: "line",
        source: "zonas",
        filter: ["all", ["==", ["get", "tipo"], "descartada"], ["!=", ["get", "ambigua"], true]],
        paint: { "line-color": "#dc2626", "line-width": 3.5 },
      });
      // Pintura por departamento: una capa por factor (color fijo por su percentil), transparentes salvo durante la secuencia.
      for (const factor of FACTORES) {
        mapa.addLayer({
          id: `pintura-${factor}`,
          type: "fill",
          source: "zonas",
          paint: { "fill-color": colorPorFactor(factor), "fill-opacity": 0 },
        });
      }
      mapa.addLayer({
        id: "pintura-borde",
        type: "line",
        source: "zonas",
        paint: { "line-color": "#ffffff", "line-width": 0.8, "line-opacity": 0 },
      });
      mapa.addLayer({
        id: "veto-relleno",
        type: "fill",
        source: "zonas",
        filter: ["==", ["get", "id"], ""],
        paint: {
          "fill-color": PINTURA_VETO.final.relleno,
          "fill-opacity": 0,
          "fill-color-transition": { duration: 600, delay: 0 },
          "fill-opacity-transition": { duration: 600, delay: 0 },
        },
      });
      mapa.addLayer({
        id: "veto-brillo",
        type: "line",
        source: "zonas",
        filter: ["==", ["get", "id"], ""],
        paint: {
          "line-color": PINTURA_VETO.final.linea,
          "line-width": PINTURA_VETO.final.ancho,
          "line-blur": PINTURA_VETO.final.difuso,
          "line-opacity": 0,
          "line-color-transition": { duration: 600, delay: 0 },
          "line-width-transition": { duration: 600, delay: 0 },
          "line-blur-transition": { duration: 600, delay: 0 },
          "line-opacity-transition": { duration: 600, delay: 0 },
        },
      });
      mapa.addLayer({
        id: "seleccion-halo",
        type: "line",
        source: "zonas",
        filter: ["==", ["get", "id"], ""],
        paint: { "line-color": "#ffffff", "line-width": 9 },
      });
      mapa.addLayer({
        id: "seleccion-borde",
        type: "line",
        source: "zonas",
        filter: ["==", ["get", "id"], ""],
        paint: { "line-color": "#f97316", "line-width": 4.5 },
      });

      for (const capa of CAPAS_CLIC) {
        mapa.on("click", capa, (evento) => {
          const id = evento.features?.[0]?.properties?.id;
          if (typeof id === "string") seleccionarRef.current(id);
        });
        mapa.on("mousemove", capa, (evento) => {
          const id = evento.features?.[0]?.properties?.id;
          mapa.getCanvas().style.cursor = "pointer";
          setSobre(typeof id === "string" ? id : null);
        });
        mapa.on("mouseleave", capa, () => {
          mapa.getCanvas().style.cursor = "";
          setSobre(null);
        });
      }
      setListo(true);
    });

    let espera: ReturnType<typeof setTimeout> | undefined;
    const observador = new ResizeObserver(() => {
      mapa.resize();
      clearTimeout(espera);
      espera = setTimeout(() => {
        const limitesActuales = limitesResultadoRef.current ?? limitesRegionRef.current;
        if (limitesActuales) mapa.fitBounds(limitesActuales, { padding: margenEncuadre(contenedor), duration: 400, maxZoom: 15 });
      }, 150);
    });
    observador.observe(contenedor);
    mapaRef.current = mapa;
    return () => {
      clearTimeout(espera);
      clearTimeout(temporizadorEntrada);
      observador.disconnect();
      mapa.remove();
      mapaRef.current = null;
      setListo(false);
    };
  }, []);

  // Análisis en vivo: ondas desde el centro, veto y alza 3D del top (src/components/vivo/revelado.ts).
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo || !revelado) return;
    return animarRevelado(mapa, revelado, { reducido: movimientoReducido() });
  }, [listo, revelado]);

  // Arco entre la mejor zona de tu preferencia y la mejor del análisis.
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo || !resultado?.comparacion) return;
    return dibujarComparacion(mapa, resultado, { reducido: movimientoReducido() });
  }, [listo, resultado]);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo) return;
    (mapa.getSource("zonas") as GeoJSONSource | undefined)?.setData(coleccion);
    const limites = limitesDe(coleccion.features.map((f) => f.geometry));
    const habiaResultado = limitesResultadoRef.current !== null;
    limitesResultadoRef.current = limites;
    mapa.resize();
    const reducido = movimientoReducido();
    // Con resultado, la cámara vuela a sus zonas; sin él (nueva búsqueda), vuelve a la región completa.
    const padding = margenEncuadre(mapa.getContainer());
    if (limites) {
      mapa.fitBounds(limites, { padding, duration: reducido ? 0 : 1500, easing: suave, maxZoom: 15 });
    } else if (habiaResultado && limitesRegionRef.current) {
      // De vuelta a la región: sin la inclinación 3D que dejó el revelado del análisis.
      const camara = mapa.cameraForBounds(limitesRegionRef.current, { padding });
      if (camara) mapa.easeTo({ ...camara, pitch: 0, bearing: 0, duration: reducido ? 0 : 1500, easing: suave });
    }
    const comunas = contornosRef.current?.features ?? [];
    comunaActivaRef.current = resultado ? comunaMostrada(resultado) : null;
    if (entradaListaRef.current) resaltarComuna(mapa, comunas, comunaActivaRef.current);
    for (const etiqueta of etiquetasComunaRef.current) etiqueta.classList.toggle(estilos.etiquetaOculta, resultado !== null);

    const elementos = elementosMarcaRef.current;
    const creadas = marcas.map((marca) => {
      const elemento = document.createElement("button");
      elemento.type = "button";
      elemento.className = marca.tipo === "top" ? estilos.marcaTop : estilos.marcaDescartada;
      if (marca.tipo === "top") elemento.textContent = marca.etiqueta;
      // Descartada: la misma cruz de trazo fino que el ícono «prohibido» del panel.
      else
        elemento.innerHTML =
          '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      elemento.setAttribute(
        "aria-label",
        marca.tipo === "top" ? `Recomendación ${marca.etiqueta}: ${marca.nombre}` : `Descartada: ${marca.nombre}`,
      );
      elemento.addEventListener("click", (evento) => {
        evento.stopPropagation();
        seleccionarRef.current(marca.id);
      });
      elementos.set(marca.id, elemento);
      return new Marker({ element: elemento }).setLngLat(marca.centroide).addTo(mapa);
    });
    return () => {
      creadas.forEach((m) => m.remove());
      elementos.clear();
    };
  }, [coleccion, marcas, listo]);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo) return;
    const filtro: Filtro = ["==", ["get", "id"], seleccion ?? ""];
    mapa.setFilter("seleccion-halo", filtro);
    mapa.setFilter("seleccion-borde", filtro);
    elementosMarcaRef.current.forEach((elemento, id) => {
      elemento.classList.toggle(estilos.marcaActiva, id === seleccion);
    });
  }, [seleccion, listo, marcas]);

  const factorPintado = pintura?.factor ?? null;
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo) return;
    const pintar = (factor: FactorId | null) => {
      for (const f of FACTORES) mapa.setPaintProperty(`pintura-${f}`, "fill-opacity", f === factor ? OPACIDAD_PINTURA : 0);
      mapa.setPaintProperty("pintura-borde", "line-opacity", factor ? 0.7 : 0);
      for (const [capa, propiedad, valor] of OPACIDAD_FINAL) mapa.setPaintProperty(capa, propiedad, factor ? 0 : valor);
    };
    try {
      pintar(factorPintado);
    } catch (error) {
      // Si la pintura falla, el mapa vuelve a su estado final de siempre.
      console.warn("No se pudo pintar el mapa por departamento", error);
      saltarPinturaRef.current?.();
      try {
        pintar(null);
      } catch {}
    }
  }, [factorPintado, listo]);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo) return;
    const fase = veto?.fase ?? null;
    const anterior = faseVetoAnteriorRef.current;
    faseVetoAnteriorRef.current = fase;
    const filtro: Filtro = ["==", ["get", "id"], veto && fase ? veto.zona : ""];
    mapa.setFilter("veto-relleno", filtro);
    mapa.setFilter("veto-brillo", filtro);
    if (!veto || !fase) return;
    const transicion = { duration: veto.animar ? 600 : 0, delay: 0 };
    for (const propiedad of ["fill-color", "fill-opacity"] as const)
      mapa.setPaintProperty("veto-relleno", `${propiedad}-transition`, transicion);
    for (const propiedad of ["line-color", "line-width", "line-blur", "line-opacity"] as const)
      mapa.setPaintProperty("veto-brillo", `${propiedad}-transition`, transicion);
    const pintura = PINTURA_VETO[fase];
    mapa.setPaintProperty("veto-relleno", "fill-color", pintura.relleno);
    mapa.setPaintProperty("veto-relleno", "fill-opacity", pintura.opacidad);
    mapa.setPaintProperty("veto-brillo", "line-color", pintura.linea);
    mapa.setPaintProperty("veto-brillo", "line-width", pintura.ancho);
    mapa.setPaintProperty("veto-brillo", "line-blur", pintura.difuso);
    mapa.setPaintProperty("veto-brillo", "line-opacity", 1);
    if (!veto.animar) return;
    if (fase === "brillo") {
      const centroide = resultado?.zonas.find((z) => z.id === veto.zona)?.centroide;
      if (centroide) {
        // offset y no padding: el padding de easeTo queda fijo en la cámara y se sumaría al de fitBounds.
        const m = margenEncuadre(mapa.getContainer());
        mapa.easeTo({
          center: centroide,
          zoom: Math.max(mapa.getZoom(), 15.3),
          duration: 900,
          offset: [(m.left - m.right) / 2, (m.top - m.bottom) / 2],
        });
      }
    } else if (fase === "final" && anterior === "veto") {
      const limites = limitesResultadoRef.current;
      if (limites) mapa.fitBounds(limites, { padding: margenEncuadre(mapa.getContainer()), duration: 1200, maxZoom: 15 });
    }
  }, [veto, listo, resultado]);

  const infoSobre = sobre ? coleccion.features.find((f) => f.properties.id === sobre)?.properties : undefined;

  return (
    <div className={estilos.envoltorio}>
      <div
        className={`${estilos.lienzo} ${pintura ? estilos.pintando : ""}`}
        // Cualquier clic o arrastre sobre el mapa termina la pintura.
        onPointerDown={pintura ? () => onSaltarPintura?.() : undefined}
      >
        <div ref={contenedorRef} className={estilos.mapa} />
        {pintura ? (
          <div className={estilos.pintura} role="status" aria-live="polite">
            <span className={estilos.pinturaPaso}>
              Departamento {pintura.indice + 1} de {pintura.total}
            </span>
            <strong>
              {ETIQUETA_FACTOR[pintura.factor]} · peso {Math.round(pintura.peso * 100)}%
            </strong>
            <span className={estilos.pinturaEscala} aria-label="Percentil del factor, de 0 a 100">
              0 <span style={{ background: `linear-gradient(90deg, ${PALETA_PUNTAJE.join(", ")})` }} /> 100
            </span>
            <button type="button" className={estilos.pinturaSaltar} onClick={() => onSaltarPintura?.()}>
              Saltar
            </button>
          </div>
        ) : null}
        {infoSobre && !pintura ? (
          <div className={estilos.tooltip}>
            <strong>{infoSobre.nombre}</strong>
            <span>
              {infoSobre.tipo === "descartada"
                ? `Descartada por el PRC · habría sacado ${formatearNumero(infoSobre.puntaje)}`
                : `${formatearNumero(infoSobre.puntaje)}/100${infoSobre.puesto ? ` · n.º ${infoSobre.puesto}` : ""}`}
            </span>
          </div>
        ) : null}
        {!resultado && !cargando && !enVivo ? (
          <div className={estilos.aviso}>Describe tu negocio y aquí verás las mejores zonas para instalarte.</div>
        ) : null}
        {!resultado && !cargando && !enVivo && entradaLista && cobertura.pendientes > 0 ? (
          <div className={estilos.leyendaRegion} role="note">
            <span>
              <i className={estilos.puntoVerificada} aria-hidden /> {cobertura.verificadas} comunas con Plan Regulador verificado
            </span>
            <span>
              <i className={estilos.puntoPendiente} aria-hidden /> {cobertura.pendientes} más, próximamente
            </span>
          </div>
        ) : null}
        {cargando ? (
          <div className={estilos.cargando} role="status">
            <span className={estilos.spinner} aria-hidden />
            Analizando zonas…
          </div>
        ) : null}
      </div>
      {resultado && escala.length > 0 ? (
        <LeyendaMapa
          atenuada={pintura !== null} escala={escala} hayDescartadas={resultado.descartadas.length > 0} hayAmbiguas={hayAmbiguas} />
      ) : null}
    </div>
  );
}

/** Sale rápido y llega suave (ease-out cúbico), para que la cámara «aterrice». */
function suave(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** Punto para la etiqueta: el promedio de los vértices del anillo exterior más grande. */
function centroDe(geometria: Polygon | MultiPolygon): [number, number] {
  const anillos = geometria.type === "Polygon" ? [geometria.coordinates[0]] : geometria.coordinates.map((p) => p[0]);
  const anillo = anillos.reduce((a, b) => ((b?.length ?? 0) > (a?.length ?? 0) ? b : a)) ?? [];
  const [lng, lat] = anillo.reduce(([x, y], [px, py]) => [x + (px ?? 0), y + (py ?? 0)], [0, 0]);
  return [lng / Math.max(anillo.length, 1), lat / Math.max(anillo.length, 1)];
}

/** Comuna que muestra el resultado: la pedida, o la de la #1 (sin comuna se analizan todas). */
function comunaMostrada(resultado: ResultadoAnalisis): string | null {
  const pedida = (resultado.perfil as { comuna?: string }).comuna;
  if (pedida) return pedida;
  const primera = resultado.top[0]?.zona ?? resultado.zonas[0]?.id;
  return primera ? comunaDeZona(primera) : null;
}

/** Sin resultado se ven todas las comunas; con resultado, la mostrada queda marcada y las demás se atenúan. */
/** Las comunas que se analizan sin nombrar ninguna: borde y nombre más marcados. */
function esPrincipal(comuna: string): boolean {
  return (COMUNAS_PREDETERMINADAS as string[]).includes(comuna);
}

/** Oculta los nombres que se superponen con uno anterior en la lista (que va por prioridad). */
function evitarChoques(etiquetas: HTMLElement[]) {
  const puestas: DOMRect[] = [];
  for (const etiqueta of etiquetas) {
    const caja = etiqueta.getBoundingClientRect();
    const choca = puestas.some(
      (o) => caja.left < o.right + 4 && caja.right > o.left - 4 && caja.top < o.bottom + 2 && caja.bottom > o.top - 2,
    );
    etiqueta.classList.toggle(estilos.etiquetaChoca, choca);
    if (!choca) puestas.push(caja);
  }
}

const AZUL_COMUNA = "#1e3a8a";
const GRIS_COMUNA = "#94a3b8";

/** Puesto de cada comuna según la distancia de su centro al centro de la región (0 = la más central). */
function rangoDesdeElCentro(comunas: Feature<Polygon | MultiPolygon, ContornoComuna>[]): number[] {
  const centros = comunas.map((f) => centroDe(f.geometry));
  const cx = centros.reduce((a, c) => a + c[0], 0) / Math.max(1, centros.length);
  const cy = centros.reduce((a, c) => a + c[1], 0) / Math.max(1, centros.length);
  const distancia = centros.map(([x, y]) => Math.hypot(x - cx, y - cy));
  const orden = distancia.map((_, i) => i).sort((a, b) => distancia[a] - distancia[b]);
  const rango = new Array<number>(comunas.length);
  orden.forEach((i, puesto) => (rango[i] = puesto));
  return rango;
}

/**
 * Sin resultado: las comunas verificadas en azul (las predeterminadas, más marcadas) y el resto en gris.
 * Con resultado: resalta la comuna activa y atenúa las demás.
 */
function resaltarComuna(mapa: MapaMapLibre, comunas: Feature<Polygon | MultiPolygon, ContornoComuna>[], activa: string | null) {
  for (const f of comunas) {
    const id = f.properties.comuna;
    if (!mapa.getLayer(`comuna-borde-${id}`)) continue;
    const verificada = esComunaVerificada(id);
    const principal = esPrincipal(id);
    const opacidad =
      activa === null ? (principal ? 0.85 : verificada ? 0.7 : 0.45) : activa === id ? 0.85 : verificada ? 0.3 : 0.2;
    const relleno = activa === null ? (principal ? 0.07 : verificada ? 0.05 : 0.03) : 0;
    mapa.setPaintProperty(`comuna-borde-${id}`, "line-color", verificada ? AZUL_COMUNA : GRIS_COMUNA);
    mapa.setPaintProperty(`comuna-borde-${id}`, "line-opacity", opacidad);
    mapa.setPaintProperty(`comuna-relleno-${id}`, "fill-color", verificada ? AZUL_COMUNA : GRIS_COMUNA);
    mapa.setPaintProperty(`comuna-relleno-${id}`, "fill-opacity", relleno);
  }
}

function movimientoReducido(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
