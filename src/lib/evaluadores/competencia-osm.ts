import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import aglomeracionJson from "../../../data/competencia/aglomeracion.json";
import localesJson from "../../../data/competencia/providencia-osm.json";
import { giroPorId } from "@/lib/normativa/giros";
import { zonasProvidencia } from "@/lib/normativa/grilla";
import { percentil } from "./percentil";
import type { Evaluador, Evidencia, Fuente, Perfil, ResultadoEvaluador, Zona } from "@/lib/types";

// Evaluador de Competencia: cuántos locales del mismo giro hay en la zona y su entorno, según OSM.
// El giro solo elige qué locales contar (por su id en el catálogo); el cálculo es el mismo para todos.

export interface LocalOsm {
  id: string;
  nombre: string | null;
  giros: string[];
  coordenadas: [number, number];
}

export const localesOsm = localesJson as unknown as {
  fuente: Fuente;
  conteo: Record<string, number>;
  locales: LocalOsm[];
};

const FUENTE_OSM = localesOsm.fuente;

/**
 * Efecto de tener locales del mismo giro cerca, definido por giro en data/competencia/aglomeracion.json.
 * "penaliza": cada competidor resta clientes. "favorece": el grupo atrae público (bienes de comparación,
 * polos gastronómicos o nocturnos).
 */
export type EfectoAglomeracion = "penaliza" | "favorece";

export const aglomeracion = aglomeracionJson as unknown as {
  nota: string;
  fuentes: Fuente[];
  efectoPorDefecto: EfectoAglomeracion;
  giros: Record<string, { efecto: EfectoAglomeracion; razon: string }>;
};

export function efectoAglomeracion(giro: string): { efecto: EfectoAglomeracion; razon?: string } {
  return aglomeracion.giros[giro] ?? { efecto: aglomeracion.efectoPorDefecto };
}

/** Entorno que cuenta como competencia directa: la zona más esta franja a su alrededor (~4 min a pie). */
export const RADIO_COMPETENCIA_M = 300;

/** Con menos locales que esto en toda la comuna, el dato de OSM es demasiado escaso para comparar zonas. */
export const MINIMO_LOCALES_COMUNA = 5;

const entornos = new Map<string, Feature<Polygon | MultiPolygon>>();
function entorno(zona: Pick<Zona, "id" | "geometria">): Feature<Polygon | MultiPolygon> {
  const clave = `${zona.id}:${RADIO_COMPETENCIA_M}`;
  let e = entornos.get(clave);
  if (!e) {
    e = turf.buffer(turf.feature(zona.geometria), RADIO_COMPETENCIA_M / 1000, { units: "kilometers", steps: 4 })!;
    entornos.set(clave, e);
  }
  return e;
}

/** Locales del giro dentro del entorno de la zona. */
export function competidoresEnEntorno(giro: string, zona: Pick<Zona, "id" | "geometria">): LocalOsm[] {
  const area = entorno(zona);
  const [minX, minY, maxX, maxY] = turf.bbox(area);
  return localesOsm.locales.filter((l) => {
    if (!l.giros.includes(giro)) return false;
    const [x, y] = l.coordenadas;
    if (x < minX || x > maxX || y < minY || y > maxY) return false;
    return turf.booleanPointInPolygon(l.coordenadas, area);
  });
}

const hectareas = (f: Feature<Polygon | MultiPolygon>) => turf.area(f) / 10_000;

/** Densidad de competidores (locales/ha) en el entorno de la zona. */
function densidad(giro: string, zona: Pick<Zona, "id" | "geometria">): number {
  return competidoresEnEntorno(giro, zona).length / hectareas(entorno(zona));
}

const referencia = new Map<string, number[]>();
function densidadesReferencia(giro: string): number[] {
  let lista = referencia.get(giro);
  if (!lista) {
    lista = zonasProvidencia.map((z) => densidad(giro, z)).sort((a, b) => a - b);
    referencia.set(giro, lista);
  }
  return lista;
}

function distanciaM(a: [number, number], b: [number, number]): number {
  return turf.distance(a, b, { units: "kilometers" }) * 1000;
}

export function evaluarCompetenciaZona(perfil: Pick<Perfil, "giro">, zona: Zona): ResultadoEvaluador {
  const giro = perfil.giro;
  const nombreGiro = giroPorId(giro)?.nombre ?? giro;
  const enComuna = localesOsm.conteo[giro] ?? 0;
  const base = { zona: zona.id, dimension: "competencia" as const, fuente: [FUENTE_OSM] };

  if (!giroPorId(giro)) {
    return {
      ...base,
      puntaje: 50,
      evidencia: [{ dato: "Competencia", valor: `sin dato: «${giro}» no está en el catálogo de giros`, fuente: FUENTE_OSM }],
    };
  }

  const competidores = competidoresEnEntorno(giro, zona);
  const ha = hectareas(entorno(zona));
  const d = competidores.length / ha;
  const evidencia: Evidencia[] = [
    {
      dato: `Locales de «${nombreGiro}» en la zona y a menos de ${RADIO_COMPETENCIA_M} m`,
      valor: competidores.length,
      unidad: "locales",
      fuente: FUENTE_OSM,
    },
    { dato: "Densidad de competidores", valor: Number(d.toFixed(2)), unidad: "locales/ha", fuente: FUENTE_OSM },
    { dato: `Locales de «${nombreGiro}» en toda Providencia según OSM`, valor: enComuna, unidad: "locales", fuente: FUENTE_OSM },
  ];

  const cercanos = competidores
    .filter((l) => l.nombre)
    .map((l) => ({ l, m: distanciaM(zona.centroide, l.coordenadas) }))
    .sort((a, b) => a.m - b.m)
    .slice(0, 3);
  for (const { l, m } of cercanos) {
    evidencia.push({
      dato: "Competidor cercano",
      valor: `${l.nombre} (a ${Math.round(m / 10) * 10} m del centro de la zona)`,
      fuente: { ...FUENTE_OSM, url: `https://www.openstreetmap.org/${l.id}` },
    });
  }

  // Si OSM casi no registra el giro en la comuna, contar 0 competidores no dice nada: puntaje neutro.
  if (enComuna < MINIMO_LOCALES_COMUNA) {
    evidencia.push({
      dato: "Advertencia",
      valor: `OSM registra solo ${enComuna} locales de «${nombreGiro}» en Providencia: dato insuficiente para comparar zonas; puntaje neutro (50).`,
      fuente: FUENTE_OSM,
    });
    return { ...base, puntaje: 50, evidencia };
  }

  // "penaliza": menos competidores que el resto de las zonas → más puntaje.
  // "favorece": más locales del giro alrededor → más puntaje (la zona es un polo del rubro).
  const { efecto, razon } = efectoAglomeracion(giro);
  const p = percentil(d, densidadesReferencia(giro));
  const puntaje = efecto === "favorece" ? p : 100 - p;
  evidencia.push(
    {
      dato: "Percentil de densidad de competidores entre las zonas de Providencia",
      valor: p,
      fuente: FUENTE_OSM,
    },
    {
      dato: "Efecto de la aglomeración para este giro",
      valor:
        efecto === "favorece"
          ? `favorece (interpretación de UBI): ${razon} Más locales del giro cerca suben el puntaje.`
          : `penaliza${razon ? ` (interpretación de UBI): ${razon}` : ""}: cada competidor cercano resta clientes; menos locales cerca suben el puntaje.`,
      fuente: aglomeracion.fuentes[0],
    },
  );
  return { ...base, fuente: [FUENTE_OSM, ...aglomeracion.fuentes], puntaje, evidencia };
}

/** Evaluador de Competencia (OpenStreetMap). Sirve para cualquier giro del catálogo con etiquetas OSM. */
export const evaluarCompetenciaOsm: Evaluador = (perfil, zonas) => zonas.map((z) => evaluarCompetenciaZona(perfil, z));
