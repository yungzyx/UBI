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
  type StyleSpecification,
} from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatearNumero } from "@/components/porque/formato";
import { ETIQUETA_FACTOR, FACTORES } from "@/lib/factores";
import { COMUNAS_PREDETERMINADAS, COMUNAS_UBI, comunaDeZona, esComunaVerificada } from "@/lib/comunas";
import type { FactorId, ResultadoAnalisis } from "@/lib/types";
import type { EstadoVeto, FaseVeto } from "@/components/veto/SecuenciaVeto";
import { animarRevelado, dibujarComparacion, MS_HASTA_ALZA, rebote } from "@/components/vivo/revelado";
import type { ResultadoParcial } from "@/components/vivo/useAnalisisEnVivo";
import { colorPara, crearEscala, PALETA_PUNTAJE, type ClaseEscala } from "./escala";
import { COLOR_MEDALLA, NOMBRE_MEDALLA } from "./medallas";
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
  /** Entrega la instancia del mapa (y `null` al desmontar): Ubi, la mascota, camina sobre él. */
  onMapa?: (mapa: MapaMapLibre | null) => void;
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
  etiqueta: string;
  nombre: string;
}

type Coleccion = FeatureCollection<Polygon | MultiPolygon, PropiedadesZona>;
type Filtro = Parameters<MapaMapLibre["setFilter"]>[1];

setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

const CENTRO_POR_DEFECTO: [number, number] = [-70.6483, -33.4569];

/**
 * Mapa base vectorial (CARTO Voyager, datos de OpenStreetMap): nítido en cualquier zoom y pantalla,
 * con avenidas y parques suaves, para que resalten las comunas y las medallas.
 */
const ESTILO_BASE = "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json";
/** Respaldo si el estilo vectorial no carga: las teselas raster de OpenStreetMap de siempre. */
const ESTILO_RESPALDO: StyleSpecification = {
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
};
const ESPERA_ESTILO_MS = 6000;
const RAYADO = "rayado-descartada";
const CAPAS_CLIC = ["zonas-relleno", "descartadas-relleno", "zonas-3d"];
/** Capas que reaccionan al cursor: el top y cada manzana del mapa de calor (nombre y puntaje). */
const CAPAS_SOBRE = [...CAPAS_CLIC, "zonas-calor"];
/** Mapa de calor: las manzanas elegibles laten despacio entre estas dos opacidades. */
const CALOR_OPACIDAD = [0.42, 0.66] as const;
const MS_LATIDO = 1700;
/**
 * Vista 3D de cada resultado: la cámara se inclina y gira despacio, el top 3 se levanta como columnas
 * (más altas cuanto mejor puntaje) y de cerca aparecen los edificios con su altura real.
 */
const INCLINACION_TOP = 50;
const ZOOM_MAX_TOP = 14.8;
const RUMBO_TOP = -18;
const INCLINACION_ZONA = 58;
const GIRO_ZONA = 45;
const GIRO_ORBITA = 40;
const MS_ORBITA = 18000;
const MS_VUELO = 1800;
const MS_ALZA = 1300;

/**
 * Altura de las columnas del top: de lejos, más metros por punto (se ven en toda la comuna). De cerca
 * quedan en ~1,8 m por punto (unos 150 m): más altas que los edificios vecinos, para que la zona destaque
 * por encima de ellos en vez de mezclarse.
 */
function alturaColumnas(alza: number): ExpressionSpecification {
  const metros = (porPunto: number): ExpressionSpecification => ["*", ["get", "puntaje"], porPunto * alza];
  return ["interpolate", ["linear"], ["zoom"], 11.5, metros(16), 13, metros(7), 15, metros(1.8)];
}

/**
 * Giro lento de la cámara alrededor del centro del espacio libre del mapa, cuando termina el vuelo.
 * Cualquier gesto del usuario lo corta. Devuelve la cancelación.
 */
function programarOrbita(mapa: MapaMapLibre, esperaMs: number): () => void {
  let cortada = false;
  const cortar = (evento: { originalEvent?: unknown }) => {
    if (evento.originalEvent) cortada = true;
  };
  mapa.on("movestart", cortar);
  const espera = setTimeout(() => {
    if (cortada || mapa.isMoving()) return;
    const contenedor = mapa.getContainer();
    const m = margenEncuadre(contenedor);
    const centro = mapa.unproject([(m.left + contenedor.clientWidth - m.right) / 2, (m.top + contenedor.clientHeight - m.bottom) / 2]);
    mapa.easeTo({ bearing: mapa.getBearing() + GIRO_ORBITA, duration: MS_ORBITA, easing: (t) => (1 - Math.cos(Math.PI * t)) / 2, around: centro });
  }, esperaMs);
  return () => {
    cortada = true;
    clearTimeout(espera);
    mapa.off("movestart", cortar);
  };
}
/**
 * Capas del estado final y su opacidad de siempre. Mientras el mapa se pinta por departamento quedan en 0
 * (incluida la selección: delataría la #1). Se usa la opacidad y no `visibility` ni un `fill-color` nuevo
 * porque esos cambios obligan a MapLibre a volver a teselar las 1.523 zonas; la opacidad no.
 */
const OPACIDAD_FINAL: [capa: string, propiedad: "fill-opacity" | "line-opacity", valor: number][] = [
  ["zonas-relleno", "fill-opacity", 0.6],
  ["zonas-calor", "fill-opacity", CALOR_OPACIDAD[1]],
  ["zonas-calor-borde", "line-opacity", 0.55],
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
    else if (riel.dataset.riel === "abajo") margen.bottom = Math.max(margen.bottom, mapa.bottom - r.top + 28);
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


/**
 * Con resultado, el mapa pinta cada zona elegible por el Plan Regulador con el color de su puntaje (mapa
 * de calor por manzana) y destaca el top 3 con su medalla. Las descartadas y las ambiguas no se pintan.
 */
export function construirCapa(resultado: ResultadoAnalisis | null) {
  const vacia: Coleccion = { type: "FeatureCollection", features: [] };
  if (!resultado) return { coleccion: vacia, escala: [] as ClaseEscala[], marcas: [] as Marca[], comunas: [] as string[] };
  const porId = new Map(resultado.zonas.map((z) => [z.id, z]));
  const elegibles = resultado.todas.filter((z) => z.normativa.permitido === true);
  const escala = crearEscala(elegibles.map((z) => z.puntajeFinal));
  const puestos = new Map(resultado.top.filter((z) => z.normativa.permitido === true).slice(0, 3).map((z, i) => [z.zona, i + 1]));
  const features: Feature<Polygon | MultiPolygon, PropiedadesZona>[] = [];
  const marcas: Marca[] = [];
  const comunas: string[] = [];

  for (const rankeada of elegibles) {
    const zona = porId.get(rankeada.zona);
    if (!zona) continue;
    const puesto = puestos.get(rankeada.zona) ?? 0;
    // En las comunas enormes el nombre solo viaja para las finalistas: el resto se rotula por su comuna.
    const nombre = zona.nombre ?? `Manzana en ${COMUNAS_UBI[comunaDeZona(zona.id)].nombre}`;
    features.push({
      type: "Feature",
      geometry: zona.geometria,
      properties: {
        id: zona.id,
        nombre,
        tipo: "rankeada",
        color: puesto > 0 ? COLOR_MEDALLA[puesto - 1] : colorPara(rankeada.puntajeFinal, escala),
        puesto,
        ambigua: false,
        puntaje: rankeada.puntajeFinal,
        ...percentiles(rankeada.puntajes),
      },
    });
    if (puesto === 0) continue;
    marcas.push({ id: zona.id, centroide: zona.centroide, etiqueta: String(puesto), nombre });
    const comuna = comunaDeZona(zona.id);
    if (!comunas.includes(comuna)) comunas.push(comuna);
  }
  marcas.sort((x, y) => Number(x.etiqueta) - Number(y.etiqueta));

  return { coleccion: { type: "FeatureCollection", features } satisfies Coleccion, escala, marcas, comunas };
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
  onMapa,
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
  const comunasActivasRef = useRef<string[] | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  // El mapa se acercó a la zona elegida: se ofrece volver a ver el top completo.
  const [enfocada, setEnfocada] = useState(false);
  const seleccionPreviaRef = useRef<{ zonas: ResultadoAnalisis["zonas"] | undefined; seleccion: string | null }>({ zonas: undefined, seleccion: null });
  const habiaResultadoRef = useRef(false);
  // El tooltip sigue al cursor sin volver a renderizar el mapa en cada movimiento.
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const puntoSobreRef = useRef<[number, number]>([0, 0]);
  const colocarTooltip = () => {
    const [x, y] = puntoSobreRef.current;
    if (tooltipRef.current) tooltipRef.current.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
  };
  const reveladoDesdeRef = useRef<number | null>(null);
  const pararOrbitaRef = useRef<() => void>(() => {});
  const zonasResultado = resultado?.zonas;
  const factorPintado = pintura?.factor ?? null;

  useEffect(() => {
    seleccionarRef.current = onSeleccionar;
  }, [onSeleccionar]);

  useEffect(() => {
    saltarPinturaRef.current = onSaltarPintura;
  }, [onSaltarPintura]);

  const onMapaRef = useRef(onMapa);
  useEffect(() => {
    onMapaRef.current = onMapa;
  }, [onMapa]);

  const { coleccion, escala, marcas, comunas: comunasTop } = useMemo(() => construirCapa(resultado), [resultado]);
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
      style: ESTILO_BASE,
      ...(limites ? { bounds: limites, fitBoundsOptions: { padding: margenEncuadre(contenedor) } } : { center: CENTRO_POR_DEFECTO, zoom: 12 }),
      attributionControl: { compact: false },
      locale: {
        "NavigationControl.ZoomIn": "Acercar",
        "NavigationControl.ZoomOut": "Alejar",
        "AttributionControl.ToggleAttribution": "Mostrar atribución",
      },
    });
    mapa.addControl(new NavigationControl({ showCompass: false }), "top-right");

    // Si el estilo vectorial no llega (sin red hacia el CDN, o tarda demasiado), el mapa sigue con el raster.
    let cargado = false;
    const usarRespaldo = () => {
      if (cargado) return;
      cargado = true; // una sola vez
      console.warn("[mapa] el estilo vectorial no cargó: se usa el mapa raster de respaldo");
      mapa.setStyle(ESTILO_RESPALDO);
    };
    const esperaEstilo = setTimeout(usarRespaldo, ESPERA_ESTILO_MS);
    const alErrorDeEstilo = (evento: { error?: { message?: string } }) => {
      if (!mapa.isStyleLoaded() && /style|Failed to fetch|NetworkError|AJAXError/i.test(evento.error?.message ?? "")) usarRespaldo();
    };
    mapa.on("error", alErrorDeEstilo);

    // Entrada: la cámara parte un poco más lejos y se acerca a la región mientras aparecen las comunas.
    const camara = limites ? mapa.cameraForBounds(limites, { padding: margenEncuadre(contenedor) }) : undefined;
    if (camara && !reducido) {
      mapa.jumpTo({ center: camara.center, zoom: (camara.zoom ?? 11) - 0.9 });
      mapa.once("load", () => mapa.easeTo({ center: camara.center, zoom: camara.zoom, duration: 1800, easing: suave }));
    }

    mapa.on("load", () => {
      cargado = true;
      clearTimeout(esperaEstilo);
      mapa.off("error", alErrorDeEstilo);
      prepararBase(mapa);
      // Las capas de UBI van debajo de los nombres del mapa base: las calles se siguen leyendo sobre las zonas.
      const bajoEtiquetas = mapa.getStyle().layers.find((capa) => capa.type === "symbol")?.id;
      const agregar = (capa: Parameters<MapaMapLibre["addLayer"]>[0]) => mapa.addLayer(capa, bajoEtiquetas);
      // Los volúmenes 3D van más arriba: sobre las calles y las manzanas dibujadas del mapa base (si no, sus
      // líneas se pintan encima de las columnas) y solo bajo los nombres.
      const capasBase = mapa.getStyle().layers;
      const sobreCalles = capasBase.slice(capasBase.findIndex((capa) => capa.id === "building-top") + 1).find((capa) => capa.type === "symbol")?.id;
      const agregar3d = (capa: Parameters<MapaMapLibre["addLayer"]>[0]) => mapa.addLayer(capa, sobreCalles ?? bajoEtiquetas);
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
          agregar({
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
          agregar({
            id: `comuna-borde-${f.properties.comuna}`,
            type: "line",
            source: "comunas",
            filter: filtro,
            paint: {
              "line-color": AZUL_COMUNA,
              "line-width": esPrincipal(id) ? 2 : 1.25,
              "line-opacity": 0,
              "line-opacity-transition": transicion,
              "line-color-transition": transicion,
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

        // Al final de la ola, el nombre de las comunas con normativa inferida (datos sintetizados) queda más tenue.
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
          resaltarComuna(mapa, comunas, comunasActivasRef.current);
          mostrarEtiquetas(etiquetasComunaRef.current, comunasActivasRef.current);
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
      // Mapa de calor: cada manzana elegible con el color de su puntaje. La opacidad late despacio (ver el efecto).
      agregar({
        id: "zonas-calor",
        type: "fill",
        source: "zonas",
        filter: ["all", ["==", ["get", "tipo"], "rankeada"], ["==", ["get", "puesto"], 0]],
        paint: {
          "fill-color": ["get", "color"],
          "fill-opacity": 0,
          "fill-opacity-transition": { duration: MS_LATIDO, delay: 0 },
        },
      });
      agregar({
        id: "zonas-calor-borde",
        type: "line",
        source: "zonas",
        filter: ["all", ["==", ["get", "tipo"], "rankeada"], ["==", ["get", "puesto"], 0]],
        paint: { "line-color": "#ffffff", "line-width": 0.7, "line-opacity": 0.55 },
      });
      agregar({
        id: "zonas-relleno",
        type: "fill",
        source: "zonas",
        filter: ["all", ["==", ["get", "tipo"], "rankeada"], [">", ["get", "puesto"], 0]],
        paint: { "fill-color": ["get", "color"], "fill-opacity": 0.6 },
      });
      agregar({
        id: "descartadas-base",
        type: "fill",
        source: "zonas",
        filter: ["==", ["get", "tipo"], "descartada"],
        paint: { "fill-color": "#9ca3af", "fill-opacity": 0.45 },
      });
      agregar({
        id: "descartadas-relleno",
        type: "fill",
        source: "zonas",
        filter: ["==", ["get", "tipo"], "descartada"],
        paint: { "fill-pattern": RAYADO },
      });
      agregar({
        id: "zonas-borde",
        type: "line",
        source: "zonas",
        filter: ["all", ["==", ["get", "tipo"], "rankeada"], [">", ["get", "puesto"], 0]],
        paint: {
          "line-color": ["get", "color"],
          "line-width": 2.5,
        },
      });
      // Edificios en 3D con la altura de OpenStreetMap: solo de cerca y solo con el mapa vectorial.
      const edificios = mapa.getStyle().layers.find((capa) => capa.id === "building");
      if (edificios?.type === "fill" && edificios["source-layer"]) {
        agregar3d({
          id: "edificios-3d",
          type: "fill-extrusion",
          source: edificios.source,
          "source-layer": edificios["source-layer"],
          minzoom: 14,
          paint: {
            "fill-extrusion-color": "#e9e4da",
            "fill-extrusion-height": ["coalesce", ["get", "height"], 8],
            "fill-extrusion-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 0.92],
          },
        });
      }
      // El top 3 como columnas con el color de su medalla; la altura la anima el efecto del resultado.
      agregar3d({
        id: "zonas-3d",
        type: "fill-extrusion",
        source: "zonas",
        filter: ["all", ["==", ["get", "tipo"], "rankeada"], [">", ["get", "puesto"], 0]],
        paint: {
          // La de plata va más clara que su medalla: el gris se perdía entre los edificios.
          "fill-extrusion-color": ["match", ["get", "puesto"], 2, "#d3dae4", ["get", "color"]],
          "fill-extrusion-height": alturaColumnas(0),
          "fill-extrusion-opacity": 0.97,
        },
      });
      agregar({
        id: "ambiguas-borde",
        type: "line",
        source: "zonas",
        filter: ["==", ["get", "ambigua"], true],
        paint: { "line-color": "#b45309", "line-width": 3, "line-dasharray": [2, 1.5] },
      });
      agregar({
        id: "descartadas-borde",
        type: "line",
        source: "zonas",
        filter: ["all", ["==", ["get", "tipo"], "descartada"], ["!=", ["get", "ambigua"], true]],
        paint: { "line-color": "#dc2626", "line-width": 3.5 },
      });
      // Pintura por departamento: una capa por factor (color fijo por su percentil), transparentes salvo durante la secuencia.
      for (const factor of FACTORES) {
        agregar({
          id: `pintura-${factor}`,
          type: "fill",
          source: "zonas",
          paint: { "fill-color": colorPorFactor(factor), "fill-opacity": 0 },
        });
      }
      agregar({
        id: "pintura-borde",
        type: "line",
        source: "zonas",
        paint: { "line-color": "#ffffff", "line-width": 0.8, "line-opacity": 0 },
      });
      agregar({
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
      agregar({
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
      // La manzana bajo el cursor se remarca.
      agregar({
        id: "sobre-borde",
        type: "line",
        source: "zonas",
        filter: ["==", ["get", "id"], ""],
        paint: { "line-color": "#0f172a", "line-width": 2.5 },
      });
      agregar({
        id: "seleccion-halo",
        type: "line",
        source: "zonas",
        filter: ["==", ["get", "id"], ""],
        paint: { "line-color": "#ffffff", "line-width": 9 },
      });
      agregar({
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
      }
      for (const capa of CAPAS_SOBRE) {
        mapa.on("mousemove", capa, (evento) => {
          const id = evento.features?.[0]?.properties?.id;
          mapa.getCanvas().style.cursor = CAPAS_CLIC.includes(capa) ? "pointer" : "default";
          puntoSobreRef.current = [evento.point.x, evento.point.y];
          colocarTooltip();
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
    onMapaRef.current?.(mapa);
    return () => {
      onMapaRef.current?.(null);
      clearTimeout(espera);
      clearTimeout(temporizadorEntrada);
      clearTimeout(esperaEstilo);
      observador.disconnect();
      mapa.remove();
      mapaRef.current = null;
      setListo(false);
    };
  }, []);

  // Mientras la cámara vuela o gira sola (análisis en vivo, resultado, zona elegida), las tarjetas se vuelven
  // translúcidas para dejar ver el mapa; al pasar el cursor por una, vuelve a verse completa (globals.css).
  // Va antes de los efectos que mueven la cámara, para alcanzar a oír su `movestart`.
  const hayAnimacion = Boolean(resultado || revelado);
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo || !hayAnimacion || movimientoReducido()) return;
    const raiz = document.documentElement;
    let apagar: ReturnType<typeof setTimeout> | undefined;
    const alEmpezar = (evento: { originalEvent?: unknown }) => {
      clearTimeout(apagar);
      // Un gesto del usuario no es la animación: las tarjetas vuelven a verse completas.
      if (evento.originalEvent) delete raiz.dataset.mapaAnimando;
      else raiz.dataset.mapaAnimando = "";
    };
    // Entre el vuelo y el giro hay una pausa corta: se espera antes de devolver las tarjetas.
    const alTerminar = () => {
      clearTimeout(apagar);
      apagar = setTimeout(() => delete raiz.dataset.mapaAnimando, 600);
    };
    mapa.on("movestart", alEmpezar);
    mapa.on("moveend", alTerminar);
    return () => {
      mapa.off("movestart", alEmpezar);
      mapa.off("moveend", alTerminar);
      clearTimeout(apagar);
      delete raiz.dataset.mapaAnimando;
    };
  }, [listo, hayAnimacion]);

  // Análisis en vivo: ondas desde el centro, veto y alza 3D del top (src/components/vivo/revelado.ts).
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo || !revelado) return;
    reveladoDesdeRef.current = performance.now();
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
    // Se encuadran todas las zonas pintadas (el mapa de calor), con el top 3 adentro.
    const limites = limitesDe(coleccion.features.map((f) => f.geometry));
    limitesResultadoRef.current = limites;
    mapa.resize();
    const comunas = contornosRef.current?.features ?? [];
    comunasActivasRef.current = resultado ? comunasTop : null;
    if (entradaListaRef.current) {
      resaltarComuna(mapa, comunas, comunasActivasRef.current);
      mostrarEtiquetas(etiquetasComunaRef.current, comunasActivasRef.current);
    }

    const elementos = elementosMarcaRef.current;
    const creadas = marcas.map((marca) => {
      const elemento = document.createElement("button");
      elemento.type = "button";
      const i = Number(marca.etiqueta) - 1;
      elemento.className = `${estilos.marcaTop} ${estilos.medalla}`;
      elemento.dataset.medalla = NOMBRE_MEDALLA[i];
      elemento.style.setProperty("--medalla", COLOR_MEDALLA[i]);
      elemento.textContent = marca.etiqueta;
      elemento.setAttribute("aria-label", `Recomendación ${marca.etiqueta} (medalla de ${NOMBRE_MEDALLA[i]}): ${marca.nombre}`);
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
  }, [coleccion, marcas, comunasTop, listo]);

  // Cámara y columnas 3D de cada consulta. Depende de las zonas del resultado y no del resultado entero:
  // la Deliberación que llega después no vuelve a mover la cámara.
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo) return;
    const reducido = movimientoReducido();
    const padding = margenEncuadre(mapa.getContainer());
    const limites = limitesResultadoRef.current;
    pararOrbitaRef.current();
    if (!limites) {
      // Nueva búsqueda: de vuelta a la región completa, plana. La tarjeta de comparación aún se está
      // cerrando, así que su margen de abajo no cuenta.
      const camara =
        habiaResultadoRef.current && limitesRegionRef.current ? mapa.cameraForBounds(limitesRegionRef.current, { padding: { ...padding, bottom: 72 } }) : undefined;
      if (camara) mapa.easeTo({ ...camara, pitch: 0, bearing: 0, duration: reducido ? 0 : 1500, easing: suave });
      habiaResultadoRef.current = false;
      return;
    }
    habiaResultadoRef.current = true;
    // La cámara vuela a las comunas del top, inclinada, y después gira despacio.
    mapa.fitBounds(limites, { padding, duration: reducido ? 0 : MS_VUELO, easing: suave, maxZoom: ZOOM_MAX_TOP, pitch: INCLINACION_TOP, bearing: RUMBO_TOP });
    if (!reducido) pararOrbitaRef.current = programarOrbita(mapa, MS_VUELO + 300);
    // Las columnas suben; si el revelado en vivo ya las mostró arriba, quedan como están.
    const desde = reveladoDesdeRef.current;
    reveladoDesdeRef.current = null;
    const subir = (alza: number) => mapa.setPaintProperty("zonas-3d", "fill-extrusion-height", alturaColumnas(alza));
    if (reducido || (desde !== null && performance.now() - desde > MS_HASTA_ALZA)) {
      subir(1);
      return () => pararOrbitaRef.current();
    }
    subir(0);
    const inicio = performance.now() + 500;
    let cuadro = requestAnimationFrame(function paso(ahora: number) {
      const t = (ahora - inicio) / MS_ALZA;
      subir(Math.max(0, rebote(t)));
      if (t < 1) cuadro = requestAnimationFrame(paso);
    });
    return () => {
      cancelAnimationFrame(cuadro);
      pararOrbitaRef.current();
    };
  }, [zonasResultado, listo]);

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

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo) return;
    mapa.setFilter("sobre-borde", ["==", ["get", "id"], sobre ?? ""]);
  }, [sobre, listo]);

  // Latido del mapa de calor: la opacidad va y viene despacio con la transición de la capa. Durante la
  // pintura por departamento no corre (esas capas quedan en 0), y con movimiento reducido queda fija.
  const hayCalor = coleccion.features.length > marcas.length;
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo || !hayCalor || factorPintado) return;
    const poner = (opacidad: number) => mapa.setPaintProperty("zonas-calor", "fill-opacity", opacidad);
    if (movimientoReducido()) {
      poner(CALOR_OPACIDAD[1]);
      return;
    }
    let alta = true;
    poner(CALOR_OPACIDAD[1]);
    const latido = setInterval(() => {
      alta = !alta;
      poner(CALOR_OPACIDAD[alta ? 1 : 0]);
    }, MS_LATIDO);
    return () => clearInterval(latido);
  }, [hayCalor, factorPintado, listo]);

  // Elegir otra zona (su medalla o su fila del ranking) acerca el mapa a ella, girando hasta verla en 3D
  // entre sus edificios. La primera vista de un resultado no se toca: muestra el top completo en su comuna.
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || !listo) return;
    const previa = seleccionPreviaRef.current;
    seleccionPreviaRef.current = { zonas: zonasResultado, seleccion };
    if (previa.zonas !== zonasResultado) {
      setEnfocada(false);
      return;
    }
    if (!seleccion || seleccion === previa.seleccion) return;
    const centroide = zonasResultado?.find((z) => z.id === seleccion)?.centroide;
    if (!centroide) return;
    // offset y no padding: el padding de easeTo queda fijo en la cámara y se sumaría al de fitBounds.
    const m = margenEncuadre(mapa.getContainer());
    mapa.easeTo({
      center: centroide,
      zoom: Math.max(mapa.getZoom(), 15.6),
      pitch: INCLINACION_ZONA,
      bearing: mapa.getBearing() + GIRO_ZONA,
      duration: movimientoReducido() ? 0 : 1600,
      easing: suave,
      offset: [(m.left - m.right) / 2, (m.top - m.bottom) / 2],
    });
    pararOrbitaRef.current();
    if (!movimientoReducido()) pararOrbitaRef.current = programarOrbita(mapa, 1600 + 300);
    setEnfocada(true);
  }, [seleccion, zonasResultado, listo]);

  const verTop = () => {
    const mapa = mapaRef.current;
    const limites = limitesResultadoRef.current;
    if (!mapa || !limites) return;
    const duracion = movimientoReducido() ? 0 : 1400;
    mapa.fitBounds(limites, { padding: margenEncuadre(mapa.getContainer()), duration: duracion, easing: suave, maxZoom: ZOOM_MAX_TOP, pitch: INCLINACION_TOP, bearing: RUMBO_TOP });
    pararOrbitaRef.current();
    if (duracion) pararOrbitaRef.current = programarOrbita(mapa, duracion + 300);
    setEnfocada(false);
  };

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
          <div
            className={estilos.tooltip}
            ref={(elemento) => {
              tooltipRef.current = elemento;
              colocarTooltip();
            }}
          >
            <strong>{infoSobre.nombre}</strong>
            <span>
              {infoSobre.tipo === "descartada"
                ? `Descartada por el PRC · habría sacado ${formatearNumero(infoSobre.puntaje)}`
                : `${formatearNumero(infoSobre.puntaje)}/100${infoSobre.puesto ? ` · n.º ${infoSobre.puesto}` : ""}`}
            </span>
          </div>
        ) : null}
        {!resultado && !cargando && !enVivo ? (
          <div className={estilos.aviso}>Describe tu negocio para empezar</div>
        ) : null}
        {resultado && enfocada && !cargando && !enVivo && !pintura ? (
          <button type="button" className={estilos.verTop} onClick={verTop}>
            Ver todo el mapa
          </button>
        ) : null}
        {resultado && escala.length > 1 && !cargando && !enVivo && !pintura ? (
          <div className={estilos.leyendaCalor} role="note" aria-label="Color de cada manzana según su puntaje UBI, de menor a mayor">
            <span>Puntaje</span>
            {formatearNumero(Math.round(escala[0].desde))}
            <i style={{ background: `linear-gradient(90deg, ${escala.map((clase) => clase.color).join(", ")})` }} aria-hidden />
            {formatearNumero(Math.round(escala[escala.length - 1].hasta))}
          </div>
        ) : null}
        {!resultado && !cargando && !enVivo && entradaLista && cobertura.pendientes > 0 ? (
          <div className={estilos.leyendaRegion} role="note">
            <span>
              <i className={estilos.puntoVerificada} aria-hidden /> {cobertura.verificadas} comunas con Plan Regulador verificado
            </span>
            <span>
              <i className={estilos.puntoPendiente} aria-hidden /> {cobertura.pendientes} más con normativa referencial (datos sintetizados)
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

/** Las comunas que se analizan sin nombrar ninguna: borde y nombre más marcados. */
function esPrincipal(comuna: string): boolean {
  return (COMUNAS_PREDETERMINADAS as string[]).includes(comuna);
}

/** Oculta los nombres que se superponen con uno anterior en la lista (que va por prioridad). */
function evitarChoques(etiquetas: HTMLElement[]) {
  const puestas: DOMRect[] = [];
  for (const etiqueta of etiquetas) {
    if (etiqueta.classList.contains(estilos.etiquetaOculta)) continue;
    const caja = etiqueta.getBoundingClientRect();
    const choca = puestas.some(
      (o) => caja.left < o.right + 4 && caja.right > o.left - 4 && caja.top < o.bottom + 2 && caja.bottom > o.top - 2,
    );
    etiqueta.classList.toggle(estilos.etiquetaChoca, choca);
    if (!choca) puestas.push(caja);
  }
}

const AZUL_COMUNA = "#1d4ed8";

/**
 * Ajustes al mapa base vectorial: los nombres de ciudades y barrios solo aparecen de cerca (de lejos los
 * nombres de comuna los pone UBI y se duplicarían). Con el raster de respaldo no hay nada que ajustar.
 */
function prepararBase(mapa: MapaMapLibre) {
  for (const capa of mapa.getStyle().layers) {
    if (capa.type === "symbol" && capa.id.startsWith("place_")) mapa.setLayerZoomRange(capa.id, 13, 24);
  }
}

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
 * Sin resultado: todas las comunas remarcadas en azul (las predeterminadas, un poco más).
 * Con resultado: solo las comunas del top 3 quedan remarcadas; las demás casi desaparecen.
 */
function resaltarComuna(mapa: MapaMapLibre, comunas: Feature<Polygon | MultiPolygon, ContornoComuna>[], activas: string[] | null) {
  for (const f of comunas) {
    const id = f.properties.comuna;
    if (!mapa.getLayer(`comuna-borde-${id}`)) continue;
    const principal = esPrincipal(id);
    const activa = activas?.includes(id) ?? false;
    const opacidad = activas === null ? (principal ? 0.8 : 0.45) : activa ? 0.9 : 0.1;
    const relleno = activas === null ? (principal ? 0.09 : 0.035) : activa ? 0.035 : 0;
    mapa.setPaintProperty(`comuna-borde-${id}`, "line-color", AZUL_COMUNA);
    mapa.setPaintProperty(`comuna-borde-${id}`, "line-opacity", opacidad);
    mapa.setPaintProperty(`comuna-borde-${id}`, "line-width", activas !== null && activa ? 2.5 : principal ? 2 : 1.25);
    mapa.setPaintProperty(`comuna-relleno-${id}`, "fill-color", AZUL_COMUNA);
    mapa.setPaintProperty(`comuna-relleno-${id}`, "fill-opacity", relleno);
  }
}

/** Sin resultado se ven todos los nombres; con resultado, solo los de las comunas del top 3, destacados. */
function mostrarEtiquetas(etiquetas: HTMLElement[], activas: string[] | null) {
  for (const etiqueta of etiquetas) {
    const activa = activas?.includes(etiqueta.dataset.comuna ?? "") ?? false;
    etiqueta.classList.toggle(estilos.etiquetaOculta, activas !== null && !activa);
    etiqueta.classList.toggle(estilos.etiquetaActiva, activa);
  }
  evitarChoques(etiquetas);
}

function movimientoReducido(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
