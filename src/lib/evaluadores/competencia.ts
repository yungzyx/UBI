import { distance } from "@turf/turf";
import type { FeatureCollection, Point } from "geojson";
import type { Evaluador, Evidencia, Fuente, Perfil, ResultadoEvaluador, Zona } from "../types";
import { datosOsm, type PropiedadesGastronomia } from "./osm-datos";

/**
 * Giro interno → valores de `amenity` de OSM que cuentan como competencia directa.
 * Solo giros cuyas etiquetas están en data/osm/gastronomia.json.
 */
export const ETIQUETAS_COMPETENCIA_POR_GIRO: Record<string, readonly string[]> = {
  restaurante: ["restaurant", "fast_food", "cafe", "bar", "pub", "food_court"],
  cafeteria: ["cafe"],
  bar: ["bar", "pub"],
};

/** Radio por defecto alrededor del centroide de la zona: unos 5 minutos a pie. */
export const RADIO_COMPETENCIA_METROS = 400;

/** Puntaje cuando no hay base de comparación (giro sin etiquetas OSM o una sola zona). */
export const PUNTAJE_NEUTRO_COMPETENCIA = 50;

export interface DatosCompetencia {
  fuente: Fuente;
  gastronomia: FeatureCollection<Point, PropiedadesGastronomia>;
}

export interface OpcionesCompetencia {
  radioMetros?: number;
}

const METROS_POR_GRADO_CONSERVADOR = 110_000;

/** Cuenta los puntos a `radioMetros` o menos de `centro` ([lng, lat]); prefiltra por bbox y mide con Turf. */
export function contarEnRadio(puntos: [number, number][], centro: [number, number], radioMetros: number): number {
  const dLat = radioMetros / METROS_POR_GRADO_CONSERVADOR;
  const dLng = radioMetros / (METROS_POR_GRADO_CONSERVADOR * Math.cos((centro[1] * Math.PI) / 180));
  let n = 0;
  for (const p of puntos) {
    if (Math.abs(p[0] - centro[0]) > dLng || Math.abs(p[1] - centro[1]) > dLat) continue;
    if (distance(centro, p, { units: "meters" }) <= radioMetros) n++;
  }
  return n;
}

/**
 * Percentil inverso del conteo de la zona entre las zonas analizadas:
 * puntaje = round(100 × (zonas con más locales + ½ × otras zonas con los mismos locales) / (N − 1)).
 * La zona con menos competencia saca 100, la con más saca 0, y empates comparten puntaje.
 * Con una sola zona no hay con qué comparar y el puntaje es neutro (50).
 */
export function puntajePorPercentil(conteo: number, conteos: readonly number[]): number {
  if (conteos.length <= 1) return PUNTAJE_NEUTRO_COMPETENCIA;
  let mas = 0;
  let iguales = -1;
  for (const c of conteos) {
    if (c > conteo) mas++;
    else if (c === conteo) iguales++;
  }
  return Math.round((100 * (mas + iguales / 2)) / (conteos.length - 1));
}

function mediana(valores: readonly number[]): number {
  const orden = [...valores].sort((a, b) => a - b);
  const m = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[m] : (orden[m - 1] + orden[m]) / 2;
}

/**
 * Evaluador de Competencia (dimensión "competencia").
 *
 * 1. Toma las etiquetas OSM del giro (`ETIQUETAS_COMPETENCIA_POR_GIRO`).
 * 2. Para cada zona cuenta los locales con esas etiquetas a `radioMetros` (400 m por defecto) del centroide.
 * 3. Puntaje 0-100 relativo a las zonas analizadas en la misma llamada (`puntajePorPercentil`):
 *    más competencia → menor puntaje. Giro sin etiquetas → 50 para todas, con la razón en la evidencia.
 *
 * Evidencia por zona: locales en el radio (con el radio y las etiquetas en la fuente) y la mediana de las zonas comparadas.
 */
export function crearEvaluadorCompetencia(datos: DatosCompetencia, opciones: OpcionesCompetencia = {}) {
  const radio = opciones.radioMetros ?? RADIO_COMPETENCIA_METROS;
  const evaluar = (perfil: Perfil, zonas: Zona[]): ResultadoEvaluador[] => {
    const etiquetas = Object.hasOwn(ETIQUETAS_COMPETENCIA_POR_GIRO, perfil.giro) ? ETIQUETAS_COMPETENCIA_POR_GIRO[perfil.giro] : undefined;
    if (!etiquetas) {
      const evidencia: Evidencia = {
        dato: `Competencia del giro "${perfil.giro}": sin etiquetas OSM asociadas, puntaje neutro`,
        valor: "sin dato",
        fuente: { ...datos.fuente, detalle: `Giro sin mapeo a etiquetas OSM; puntaje neutro ${PUNTAJE_NEUTRO_COMPETENCIA}` },
      };
      return zonas.map((zona) => ({
        zona: zona.id,
        dimension: "competencia",
        puntaje: PUNTAJE_NEUTRO_COMPETENCIA,
        evidencia: [evidencia],
        fuente: [datos.fuente],
      }));
    }
    const filtro = new Set(etiquetas);
    const puntos = datos.gastronomia.features
      .filter((f) => filtro.has(f.properties.amenity))
      .map((f) => f.geometry.coordinates as [number, number]);
    const conteos = zonas.map((zona) => contarEnRadio(puntos, zona.centroide, radio));
    const med = mediana(conteos);
    const fuenteConteo: Fuente = {
      ...datos.fuente,
      detalle: `amenity=${etiquetas.join("|")} a ${radio} m o menos del centroide de la zona; ${datos.fuente.detalle ?? ""}`.trim(),
    };
    const fuenteComparacion: Fuente = {
      ...datos.fuente,
      detalle: `Mediana entre las ${zonas.length} zonas analizadas; el puntaje es el percentil inverso del conteo`,
    };
    return zonas.map((zona, i) => ({
      zona: zona.id,
      dimension: "competencia",
      puntaje: puntajePorPercentil(conteos[i], conteos),
      evidencia: [
        { dato: `Locales gastronómicos a ${radio} m`, valor: conteos[i], unidad: "locales", fuente: fuenteConteo },
        { dato: `Mediana de locales gastronómicos a ${radio} m en las zonas analizadas`, valor: med, unidad: "locales", fuente: fuenteComparacion },
      ],
      fuente: [datos.fuente],
    }));
  };
  return evaluar satisfies Evaluador;
}

/** Evaluador de Competencia con los datos OSM precargados de Providencia y radio de 400 m. */
export const evaluarCompetencia: Evaluador = crearEvaluadorCompetencia(datosOsm);
