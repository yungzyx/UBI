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
