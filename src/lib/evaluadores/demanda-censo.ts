import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import manzanasJson from "../../../data/demanda/providencia-manzanas.json";
import publicosJson from "../../../data/demanda/publicos.json";
import { aligerarEvidencia } from "./evidencia-ligera";
import { percentil } from "./percentil";

export { percentil };
import type { Evaluador, Evidencia, Fuente, Perfil, ResultadoEvaluador, Zona } from "@/lib/types";

// Evaluador de Demanda: cuánta gente del público objetivo vive cerca de cada zona, según el Censo 2024.
// No sabe nada del giro: lo que cambia entre giros son los públicos (los que eligió la IA en
// `perfil.factores.parametros.demanda`, o `perfil.publicoObjetivo`), definidos como datos en
// data/demanda/publicos.json. "Cerca" es un radio alrededor del centro de la zona (400 m por defecto):
// las zonas del motor son trozos de manzana, demasiado chicos para contar solo lo que cae dentro.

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

const cantidad = (p: PublicoMedible, totales: Record<string, number>) =>
  p.variables.reduce((s, v) => s + (totales[v] ?? 0), 0);

/** Radio del vecindario si el perfil no trae uno (~5 min a pie). */
export const RADIO_VECINDARIO_M = 400;

const M_POR_GRADO_LAT = 110_574;
/** Distancia en metros, aproximación equirectangular (error < 0,1 % a la escala de una comuna). */
function metros(a: [number, number], b: [number, number]): number {
  const lat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  const dx = (a[0] - b[0]) * Math.cos(lat) * 111_320;
  const dy = (a[1] - b[1]) * M_POR_GRADO_LAT;
  return Math.hypot(dx, dy);
}

/** Suma de las variables censales de las manzanas cuyo punto interior está a `radioM` o menos de `centro`. */
export function agregarVecindario(centro: [number, number], radioM: number): { manzanas: number; totales: Record<string, number> } {
  const totales: Record<string, number> = Object.fromEntries(manzanasCenso.variables.map((v) => [v, 0]));
  let manzanas = 0;
  for (const { punto, props } of puntosManzana) {
    if (metros(centro, punto) > radioM) continue;
    manzanas++;
    for (const v of manzanasCenso.variables) totales[v] += props[v] ?? 0;
  }
  return { manzanas, totales };
}

// Distribución de referencia del vecindario: el mismo radio centrado en cada manzana de Providencia.
// No depende de la grilla de zonas ni de qué zonas vengan en la llamada.
const referenciaVecindario = new Map<string, number[]>();
function vecindarioReferencia(codigo: string, p: PublicoMedible, radioM: number): number[] {
  const clave = `${codigo}:${radioM}`;
  let lista = referenciaVecindario.get(clave);
  if (!lista) {
    lista = puntosManzana.map((m) => cantidad(p, agregarVecindario(m.punto, radioM).totales)).sort((a, b) => a - b);
    referenciaVecindario.set(clave, lista);
  }
  return lista;
}

type PerfilDemanda = Pick<Perfil, "publicoObjetivo"> & Partial<Pick<Perfil, "factores">>;

/** Códigos de público a evaluar: los que eligió la IA, si no los del perfil, y si no el por defecto. */
export function publicosDelPerfil(perfil: PerfilDemanda): string[] {
  const elegidos = perfil.factores?.parametros.demanda?.publicos ?? perfil.publicoObjetivo;
  return elegidos.length > 0 ? [...new Set(elegidos)] : [publicos.publicoPorDefecto];
}

/** Radio del vecindario: el que eligió la IA, o 400 m. */
export const radioDelPerfil = (perfil: PerfilDemanda) => perfil.factores?.parametros.demanda?.radioM ?? RADIO_VECINDARIO_M;

export function evaluarDemandaZona(perfil: PerfilDemanda, zona: Zona): ResultadoEvaluador {
  const radioM = radioDelPerfil(perfil);
  const { manzanas, totales } = agregarVecindario(zona.centroide, radioM);
  const evidencia: Evidencia[] = [
    { dato: `Manzanas censales a ${radioM} m o menos del centro de la zona`, valor: manzanas, fuente: FUENTE_CENSO },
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
    const p = percentil(n, vecindarioReferencia(codigo, def, radioM));
    puntajes.push(p);
    evidencia.push(
      { dato: `${def.nombre} que viven a ${radioM} m o menos`, valor: n, unidad: def.unidad, fuente: FUENTE_CENSO },
      {
        dato: `Percentil entre los vecindarios de ${radioM} m de cada manzana de Providencia (${def.nombre.toLowerCase()})`,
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
  return { zona: zona.id, dimension: "demanda", puntaje, evidencia: aligerarEvidencia(evidencia, [FUENTE_CENSO]), fuente: [FUENTE_CENSO], ...(puntajes.length ? {} : { sinDato: true as const }) };
}

/** Evaluador de Demanda (Censo 2024, INE). Independiente del giro: depende del público objetivo. */
export const evaluarDemandaCenso: Evaluador = (perfil, zonas) => zonas.map((z) => evaluarDemandaZona(perfil, z));
