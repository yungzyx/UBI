import { distance } from "@turf/turf";
import type { ComunaUBI } from "@/lib/comunas";
import type { Perfil, Zona } from "@/lib/types";

/** Forma acordada para `Perfil.ubicacion` (ubi#21). Se reemplaza por el tipo de types.ts cuando llegue a main. */
export interface Ubicacion {
  referencia: string;
  lat: number;
  lng: number;
  radioM: number;
}

/** `comuna`: la que nombra el usuario («en Ñuñoa»); sin ubicación, el análisis se acota a ella. */
export type PerfilConUbicacion = Perfil & { ubicacion?: Ubicacion; comuna?: ComunaUBI };

export const RADIO_UBICACION_M = 800;

export function distanciaM(a: [number, number], b: [number, number]): number {
  return distance(a, b, { units: "meters" });
}

/** Zonas cuyo centroide está dentro del radio de la ubicación del perfil; sin ubicación, todas. */
export function zonasEnRadio(perfil: PerfilConUbicacion, zonas: Zona[]): Zona[] {
  const u = perfil.ubicacion;
  if (!u) return zonas;
  return zonas.filter((z) => distanciaM(z.centroide, [u.lng, u.lat]) <= u.radioM);
}
