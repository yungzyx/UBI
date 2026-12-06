import * as turf from "@turf/turf";
import avisosJson from "../../../data/avisos/providencia.json";
import type { Fuente, SelloUBI } from "@/lib/types";
import { calcularSello } from "./evaluador";
import { zonasProvidencia } from "./grilla";
import { evaluarUso, type EstadoUso } from "./prc-providencia";
import type { AvisoExtraido } from "../../../scripts/datos/avisos-providencia";

// Avisos reales (extraídos de portales) cruzados con la normativa: zona de análisis, zona PRC y Sello UBI.
// No usan el contrato `Aviso` de types.ts, que exige `datoDeEjemplo: true`: estos no son de ejemplo.

export type { AvisoExtraido };

export const avisosProvidencia = avisosJson as unknown as { fuente: Fuente; avisos: AvisoExtraido[] };

export interface AvisoUbicado extends AvisoExtraido {
  /** Zona de análisis (Zona.id) donde cae el aviso, si cae en una. */
  zona: string | null;
  /** Sello UBI del punto; null si el aviso no trae coordenadas. */
  sello: SelloUBI | null;
}

function zonaDeAnalisis(punto: [number, number]): string | null {
  for (const z of zonasProvidencia) {
    const [minX, minY, maxX, maxY] = turf.bbox(z.geometria);
    const [x, y] = punto;
    if (x < minX || x > maxX || y < minY || y > maxY) continue;
    if (turf.booleanPointInPolygon(punto, turf.feature(z.geometria))) return z.id;
  }
  return null;
}

let ubicados: AvisoUbicado[] | undefined;
/** Todos los avisos con su zona y su Sello UBI (calculado una vez). */
export function avisosConSello(): AvisoUbicado[] {
  ubicados ??= avisosProvidencia.avisos.map((a) => ({
    ...a,
    zona: a.coordenadas ? zonaDeAnalisis(a.coordenadas) : null,
    sello: a.coordenadas ? calcularSello({ coordenadas: a.coordenadas }) : null,
  }));
  return ubicados;
}

/** Estado normativo del giro en el aviso: permitido, condicionado, prohibido, o sin dato si no hay ubicación. */
export function usoEnAviso(giro: string, aviso: AvisoUbicado): EstadoUso {
  if (!aviso.sello?.zonaPRC) return "sin_dato";
  return evaluarUso(giro, aviso.sello.zonaPRC).estado;
}

/** Avisos donde el giro está permitido (los del Sello), opcionalmente dentro de ciertas zonas de análisis. */
export function avisosParaGiro(giro: string, zonas?: string[]): AvisoUbicado[] {
  return avisosConSello().filter(
    (a) => a.sello?.girosPermitidos.includes(giro) && (!zonas || (a.zona !== null && zonas.includes(a.zona))),
  );
}
