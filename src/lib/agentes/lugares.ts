import datos from "@data/demo-cache/lugares-providencia.json";
import { RADIO_UBICACION_M, type Ubicacion } from "@/lib/motor";
import type { Fuente } from "@/lib/types";
import { normalizarTexto } from "./config";

export interface Lugar {
  id: string;
  nombre: string;
  tipo: "metro" | "barrio" | "hito";
  lat: number;
  lng: number;
  alias: string[];
  fuente: Fuente;
}

export const LUGARES = datos.lugares as Lugar[];

/** Lugar del gazetteer cuyo alias más largo aparece en el texto como palabras completas. */
export function buscarLugar(texto: string, lugares: Lugar[] = LUGARES): Lugar | undefined {
  const t = normalizarTexto(texto);
  let mejor: { lugar: Lugar; largo: number } | undefined;
  for (const lugar of lugares) {
    for (const alias of lugar.alias) {
      if (alias.length <= (mejor?.largo ?? 0)) continue;
      if (new RegExp(`(^|[^a-z0-9])${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(t)) {
        mejor = { lugar, largo: alias.length };
      }
    }
  }
  return mejor?.lugar;
}

/** Resuelve una referencia a coordenadas con el gazetteer; sin calce no hay ubicación. */
export function resolverUbicacion(
  referencia: string | null | undefined,
  radioM: number = RADIO_UBICACION_M,
  lugares: Lugar[] = LUGARES,
): Ubicacion | undefined {
  if (!referencia?.trim()) return undefined;
  const lugar = buscarLugar(referencia, lugares);
  return lugar ? { referencia: lugar.nombre, lat: lugar.lat, lng: lugar.lng, radioM } : undefined;
}
