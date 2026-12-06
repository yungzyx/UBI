import providencia from "@data/demo-cache/lugares-providencia.json";
import nunoa from "@data/demo-cache/lugares-nunoa.json";
import lasCondes from "@data/demo-cache/lugares-las-condes.json";
import laFlorida from "@data/demo-cache/lugares-la-florida.json";
import { LUGARES_GENERADOS, NOMBRES_COMUNA_GENERADOS } from "./lugares.generado";
import type { ComunaUBI } from "@/lib/comunas";
import { RADIO_UBICACION_M, type Ubicacion } from "@/lib/motor";
import type { Fuente } from "@/lib/types";
import { normalizarTexto } from "./config";

export type ComunaLugar = ComunaUBI;

export interface Lugar {
  id: string;
  nombre: string;
  tipo: "metro" | "barrio" | "hito";
  lat: number;
  lng: number;
  alias: string[];
  /** Comuna del lugar (las estaciones del buffer se asignan a la comuna más cercana). */
  comuna?: ComunaLugar;
  fuente: Fuente;
}

/** Gazetteer de todas las comunas (data/demo-cache/lugares-*.json, generados por generar-lugares.ts). */
export const LUGARES = [...providencia.lugares, ...nunoa.lugares, ...lasCondes.lugares, ...laFlorida.lugares, ...LUGARES_GENERADOS] as Lugar[];

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lugar del gazetteer cuyo alias más largo aparece en el texto como palabras completas. */
export function buscarLugar(texto: string, lugares: Lugar[] = LUGARES): Lugar | undefined {
  const t = normalizarTexto(texto);
  let mejor: { lugar: Lugar; largo: number } | undefined;
  for (const lugar of lugares) {
    for (const alias of lugar.alias) {
      if (alias.length <= (mejor?.largo ?? 0)) continue;
      if (new RegExp(`(^|[^a-z0-9])${escapar(alias)}([^a-z0-9]|$)`).test(t)) {
        mejor = { lugar, largo: alias.length };
      }
    }
  }
  return mejor?.lugar;
}

/** Cómo se escribe cada comuna (normalizado: sin tildes y con «ñ» → «n»). */
const NOMBRES_COMUNA: Record<ComunaLugar, string[]> = {
  providencia: ["providencia"],
  nunoa: ["nunoa"],
  "las-condes": ["las condes"],
  "la-florida": ["la florida"],
  ...NOMBRES_COMUNA_GENERADOS,
} as Record<ComunaLugar, string[]>;

/**
 * Comuna nombrada en el texto («Ñuñoa», «Nunoa», «ñuñoa», «Providencia»), como palabra completa.
 * Si nombra más de una, la primera mencionada; si no nombra ninguna, undefined.
 */
export function resolverComuna(texto: string): ComunaLugar | undefined {
  const t = normalizarTexto(texto ?? "");
  let primera: { comuna: ComunaLugar; pos: number } | undefined;
  for (const [comuna, nombres] of Object.entries(NOMBRES_COMUNA) as [ComunaLugar, string[]][]) {
    for (const nombre of nombres) {
      const m = new RegExp(`(^|[^a-z0-9])${escapar(nombre)}([^a-z0-9]|$)`).exec(t);
      if (!m) continue;
      const pos = m.index + m[1].length;
      if (!primera || pos < primera.pos) primera = { comuna, pos };
    }
  }
  return primera?.comuna;
}

/**
 * «Cerca de Tobalaba», «near Los Leones metro station»: el nombre de la estación sin la palabra «metro».
 * Solo estaciones, y nunca un nombre que también es comuna (la estación Ñuñoa): «en Ñuñoa» es la comuna.
 */
function buscarEstacionPorNombre(texto: string, lugares: Lugar[]): Lugar | undefined {
  const t = normalizarTexto(texto);
  const comunas = new Set(Object.values(NOMBRES_COMUNA).flat());
  let mejor: { lugar: Lugar; largo: number } | undefined;
  for (const lugar of lugares) {
    if (lugar.tipo !== "metro") continue;
    const nombre = normalizarTexto(lugar.nombre).replace(/^metro\s+/, "");
    if (nombre.length < 4 || comunas.has(nombre) || nombre.length <= (mejor?.largo ?? 0)) continue;
    if (new RegExp(`(^|[^a-z0-9])${escapar(nombre)}([^a-z0-9]|$)`).test(t)) mejor = { lugar, largo: nombre.length };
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
  const lugar = buscarLugar(referencia, lugares) ?? buscarEstacionPorNombre(referencia, lugares);
  return lugar ? { referencia: lugar.nombre, lat: lugar.lat, lng: lugar.lng, radioM } : undefined;
}
