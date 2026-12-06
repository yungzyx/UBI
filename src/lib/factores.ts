import type { FactorId } from "./types";
import metaNegocios from "../../data/osm/negocios-meta.json";

/** Catálogo fijo de factores, en el orden en que se muestran y se ponderan. */
export const FACTORES: readonly FactorId[] = [
  "demanda",
  "atractores",
  "competencia",
  "costo",
  "acceso_metro",
  "acceso_buses",
  "acceso_vehicular",
];

export const ETIQUETA_FACTOR: Record<FactorId, string> = {
  demanda: "Demanda",
  atractores: "Atractores",
  competencia: "Competencia",
  costo: "Costo",
  acceso_metro: "Acceso en Metro",
  acceso_buses: "Acceso en bus",
  acceso_vehicular: "Acceso en auto",
};

export const DESCRIPCION_FACTOR: Record<FactorId, string> = {
  demanda: "¿Vive cerca tu público objetivo?",
  atractores: "Lugares cercanos que te traen clientes",
  competencia: "Negocios del rubro cerca, según si conviene evitarlos o agruparse",
  costo: "Precio del suelo de referencia: más barato, más puntaje",
  acceso_metro: "Cercanía a una estación de Metro",
  acceso_buses: "Paraderos de bus cerca",
  acceso_vehicular: "Vía principal cerca: autos, carga y estacionamiento",
};

/** Aviso que ve el usuario cuando el perfil se armó sin IA (`Perfil.factores.origen === "generico"`). */
export const AVISO_SIN_IA = "No se pudo analizar el tipo de negocio sin el asistente de IA";

/** Factores que aplican al perfil (peso > 0), de mayor a menor peso. */
export function factoresElegidos(pesos: Record<FactorId, number>): FactorId[] {
  return FACTORES.filter((f) => (pesos[f] ?? 0) > 0).sort((a, b) => pesos[b] - pesos[a]);
}

/** Radios que la IA puede elegir para demanda, atractores y competencia. */
export const RADIO_MIN_M = 150;
export const RADIO_MAX_M = 2000;

export function acotarRadio(radioM: number): number {
  return Math.round(Math.min(RADIO_MAX_M, Math.max(RADIO_MIN_M, radioM)));
}

/** Etiquetas OSM "clave=valor" que existen en data/osm/negocios.json, con su conteo. */
export const CONTEO_ETIQUETAS_OSM: Readonly<Record<string, number>> = metaNegocios.etiquetas;

export function esEtiquetaOsm(etiqueta: string): boolean {
  return Object.hasOwn(CONTEO_ETIQUETAS_OSM, etiqueta);
}

/** Pesos iguales entre todos los factores, en centésimos que suman 1. */
export function pesosIguales(): Record<FactorId, number> {
  const base = Math.floor(100 / FACTORES.length);
  const resto = 100 - base * FACTORES.length;
  return Object.fromEntries(FACTORES.map((f, i) => [f, (base + (i < resto ? 1 : 0)) / 100])) as Record<FactorId, number>;
}
