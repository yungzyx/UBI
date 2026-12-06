import { COMUNAS_UBI, COMUNAS_VERIFICADAS, comunaDeZona, type ComunaUBI } from "@/lib/comunas";

export interface OtraComuna {
  id: ComunaUBI;
  nombre: string;
}

/**
 * Comunas donde UBI busca, sin la que ya se está mostrando (la de la zona #1). Son los atajos de
 * «Ajustar búsqueda»: el usuario vio el resultado en una comuna y quiere probar en otra.
 */
export function otrasComunas(zonaTop?: string): OtraComuna[] {
  const actual = zonaTop ? comunaDeZona(zonaTop) : null;
  return COMUNAS_VERIFICADAS.filter((id) => id !== actual).map((id) => ({ id, nombre: COMUNAS_UBI[id].nombre }));
}

/** Mensaje que se envía al elegir otra comuna: se suma al historial, igual que si lo escribiera el usuario. */
export const mensajeOtraComuna = (nombre: string) => `Prefiero buscar en ${nombre}`;

/**
 * Cambios de un toque sobre un resultado. Cada uno se envía como un mensaje más del usuario (con el
 * historial): el Intérprete sube el peso de esa prioridad y el motor vuelve a calcular.
 */
export const AJUSTES_RAPIDOS = [
  { etiqueta: "Más cerca del Metro", texto: "Prefiero estar más cerca del Metro" },
  { etiqueta: "Menos competencia", texto: "Prefiero una zona con poca competencia" },
  { etiqueta: "Suelo más barato", texto: "Prefiero zonas con el suelo más barato" },
  { etiqueta: "Más gente en la calle", texto: "Prefiero zonas con más movimiento de gente en la calle" },
] as const;
