// Comunas que UBI tiene cargadas. Módulo sin dependencias de Node: lo usan el motor, la normativa y la UI.

import { COMUNAS_GENERADAS } from "./comunas.generado";

export const COMUNAS_UBI = {
  providencia: { nombre: "Providencia", cut: "13123", archivoZonas: "zonas.geojson" },
  nunoa: { nombre: "Ñuñoa", cut: "13120", archivoZonas: "zonas-nunoa.geojson" },
  "las-condes": { nombre: "Las Condes", cut: "13114", archivoZonas: "zonas-las-condes.geojson" },
  "la-florida": { nombre: "La Florida", cut: "13110", archivoZonas: "zonas-la-florida.geojson" },
  // El resto del Gran Santiago, registrado por scripts/datos/registrar-comunas.ts.
  ...COMUNAS_GENERADAS,
} as const;
export type ComunaUBI = keyof typeof COMUNAS_UBI;
export const COMUNA_POR_DEFECTO: ComunaUBI = "providencia";
export const LISTA_COMUNAS = Object.keys(COMUNAS_UBI) as ComunaUBI[];

/**
 * Comunas que se analizan juntas cuando el usuario no nombra comuna ni lugar. Con 34 comunas hay unas 70.000
 * zonas y el motor tardaría ~1 minuto: las demás se analizan cuando el usuario las nombra o pide un lugar en ellas.
 */
export const COMUNAS_PREDETERMINADAS: ComunaUBI[] = ["providencia", "nunoa", "las-condes", "la-florida"];

/**
 * Comuna de una zona según su id ("mz-<código de manzana del INE>", que empieza con el CUT de la
 * comuna). Las zonas de prueba o de otro origen caen en la comuna por defecto.
 */
export function comunaDeZona(id: string): ComunaUBI {
  const cut = id.startsWith("mz-") ? id.slice(3, 8) : "";
  return LISTA_COMUNAS.find((c) => COMUNAS_UBI[c].cut === cut) ?? COMUNA_POR_DEFECTO;
}
