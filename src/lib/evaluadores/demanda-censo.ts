import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import manzanasJson from "../../../data/demanda/providencia-manzanas.json";
import publicosJson from "../../../data/demanda/publicos.json";
import { zonasProvidencia } from "@/lib/normativa/grilla";
import { percentil } from "./percentil";

export { percentil };
import type { Evaluador, Evidencia, Fuente, Perfil, ResultadoEvaluador, Zona } from "@/lib/types";

// Evaluador de Demanda: cuánta gente del público objetivo vive en cada zona, según el Censo 2024.
// No sabe nada del giro: lo que cambia entre giros es `perfil.publicoObjetivo`, y cada público se
// define como datos en data/demanda/publicos.json.

export interface PublicoMedible {
  nombre: string;
  unidad: string;
  variables: string[];
  descripcion: string;
  limitacion?: string;
}
export interface PublicoSinDato {
  nombre: string;
  sinDato: string;
}
export type DefinicionPublico = PublicoMedible | PublicoSinDato;

export const publicos = publicosJson as unknown as {
  nota: string;
  publicoPorDefecto: string;
  publicos: Record<string, DefinicionPublico>;
};

type PropiedadesManzana = Record<string, number | null>;
type FeatureManzana = Feature<Polygon | MultiPolygon, PropiedadesManzana> & { id: string };

export const manzanasCenso = manzanasJson as unknown as {
  fuente: Fuente;
  variables: string[];
  features: FeatureManzana[];
};

const FUENTE_CENSO = manzanasCenso.fuente;

export const esMedible = (p: DefinicionPublico): p is PublicoMedible => "variables" in p;

/** Cada manzana se asigna a la zona que contiene un punto interior suyo (las manzanas no se parten). */
const puntosManzana = manzanasCenso.features.map((m) => ({
  punto: turf.pointOnFeature(m).geometry.coordinates as [number, number],
  props: m.properties,
}));

/** Suma de las variables censales de las manzanas cuyo punto interior cae en la zona. */
export function agregarCenso(geometria: Polygon | MultiPolygon): { manzanas: number; totales: Record<string, number> } {
  const zona = turf.feature(geometria);
  const [minX, minY, maxX, maxY] = turf.bbox(zona);
  const totales: Record<string, number> = Object.fromEntries(manzanasCenso.variables.map((v) => [v, 0]));
  let manzanas = 0;
  for (const { punto, props } of puntosManzana) {
    const [x, y] = punto;
    if (x < minX || x > maxX || y < minY || y > maxY) continue;
    if (!turf.booleanPointInPolygon(punto, zona)) continue;
    manzanas++;
    for (const v of manzanasCenso.variables) totales[v] += props[v] ?? 0;
  }
  return { manzanas, totales };
}

const hectareas = (geometria: Polygon | MultiPolygon) => turf.area(turf.feature(geometria)) / 10_000;

const cantidad = (p: PublicoMedible, totales: Record<string, number>) =>
  p.variables.reduce((s, v) => s + (totales[v] ?? 0), 0);

// Distribución de referencia: densidad de cada público en todas las zonas de análisis de Providencia.
// Así el puntaje de una zona no depende de qué otras zonas vengan en la misma llamada.
let referencia: Map<string, number[]> | undefined;
function densidadesReferencia(codigo: string, p: PublicoMedible): number[] {
  referencia ??= new Map();
  let lista = referencia.get(codigo);
  if (!lista) {
    lista = zonasProvidencia
      .map((z) => cantidad(p, agregarCenso(z.geometria).totales) / hectareas(z.geometria))
      .sort((a, b) => a - b);
    referencia.set(codigo, lista);
  }
  return lista;
}

/** Códigos de público a evaluar: los del perfil, o el por defecto si viene vacío. */
export function publicosDelPerfil(perfil: Pick<Perfil, "publicoObjetivo">): string[] {
  return perfil.publicoObjetivo.length > 0 ? perfil.publicoObjetivo : [publicos.publicoPorDefecto];
}

export function evaluarDemandaZona(perfil: Pick<Perfil, "publicoObjetivo">, zona: Zona): ResultadoEvaluador {
  const { manzanas, totales } = agregarCenso(zona.geometria);
  const ha = hectareas(zona.geometria);
  const evidencia: Evidencia[] = [
    { dato: "Manzanas censales en la zona", valor: manzanas, fuente: FUENTE_CENSO },
    { dato: "Superficie de la zona", valor: Number(ha.toFixed(1)), unidad: "ha", fuente: FUENTE_CENSO },
  ];
  const puntajes: number[] = [];

  for (const codigo of publicosDelPerfil(perfil)) {
    const def = publicos.publicos[codigo];
    if (!def) {
      evidencia.push({
        dato: `Público «${codigo}»`,
        valor: "sin dato: público no definido en data/demanda/publicos.json",
        fuente: FUENTE_CENSO,
      });
      continue;
    }
    if (!esMedible(def)) {
      evidencia.push({ dato: def.nombre, valor: `sin dato: ${def.sinDato}`, fuente: FUENTE_CENSO });
      continue;
    }
    const n = cantidad(def, totales);
    const densidad = ha > 0 ? n / ha : 0;
    const p = percentil(densidad, densidadesReferencia(codigo, def));
    puntajes.push(p);
    evidencia.push(
      { dato: `${def.nombre} que viven en la zona`, valor: n, unidad: def.unidad, fuente: FUENTE_CENSO },
      {
        dato: `Densidad de ${def.nombre.toLowerCase()}`,
        valor: Number(densidad.toFixed(1)),
        unidad: `${def.unidad}/ha`,
        fuente: FUENTE_CENSO,
      },
      {
        dato: `Percentil de densidad entre las zonas de Providencia (${def.nombre.toLowerCase()})`,
        valor: p,
        fuente: { ...FUENTE_CENSO, detalle: `${FUENTE_CENSO.detalle} Variables: ${def.variables.join(" + ")}.` },
      },
    );
    if (def.limitacion) evidencia.push({ dato: "Limitación", valor: def.limitacion, fuente: FUENTE_CENSO });
  }

  // Sin ningún público medible no se afirma nada: puntaje neutro.
  const puntaje = puntajes.length ? Math.round(puntajes.reduce((s, x) => s + x, 0) / puntajes.length) : 50;
  if (!puntajes.length) {
    evidencia.push({
      dato: "Demanda",
      valor: "sin dato para el público pedido; puntaje neutro (50)",
      fuente: FUENTE_CENSO,
    });
  }
  return { zona: zona.id, dimension: "demanda", puntaje, evidencia, fuente: [FUENTE_CENSO] };
}

/** Evaluador de Demanda (Censo 2024, INE). Independiente del giro: depende del público objetivo. */
export const evaluarDemandaCenso: Evaluador = (perfil, zonas) => zonas.map((z) => evaluarDemandaZona(perfil, z));
