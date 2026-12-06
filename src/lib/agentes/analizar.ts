import { zonasEnRadio, type PerfilConUbicacion } from "@/lib/motor";
import type { Perfil, ResultadoAnalisis, Zona, ZonaDescartada, ZonaRankeada } from "@/lib/types";
import type { ConfigDemo } from "./config";
import { explicar, type ResultadoExplicador } from "./explicador";
import { interpretar, type ResultadoInterprete } from "./interprete";
import type { LLM } from "./llm";

export type AnalizarZonas = (
  perfil: Perfil,
  zonas: Zona[],
) => { top: ZonaRankeada[]; todas: ZonaRankeada[]; descartadas: ZonaDescartada[] };

export interface DependenciasAnalisis {
  llm: LLM | null;
  config?: ConfigDemo;
  obtenerZonas: () => Zona[] | Promise<Zona[]>;
  analizarZonas: AnalizarZonas;
}

export interface Analisis {
  resultado: ResultadoAnalisis;
  interprete: Omit<ResultadoInterprete, "perfil">;
  explicador: Omit<ResultadoExplicador, "explicacion">;
}

export async function analizar(texto: string, deps: DependenciasAnalisis): Promise<Analisis> {
  const { perfil: interpretado, ...interprete } = await interpretar(texto, { llm: deps.llm, config: deps.config });
  const { perfil, zonas } = acotarAlRadio(interpretado, await deps.obtenerZonas());
  const { top, todas, descartadas } = deps.analizarZonas(perfil, zonas);
  const { explicacion, ...explicador } = await explicar({ perfil, top, descartadas, zonas }, { llm: deps.llm });
  const resultado = { perfil, zonas, top, todas, descartadas, explicacion };
  return { resultado: perfil.ubicacion ? resultado : recortarEvidencia(resultado), interprete, explicador };
}

export const TAMANO_SHORTLIST = 8;

/**
 * Sin ubicación se evalúa la comuna entera y la respuesta pasa de 8 MB (Vercel corta en ~4,5 MB).
 * `todas` y `descartadas` conservan el vector de puntajes y el dictamen normativo (razón, artículo y
 * fuente) de cada zona, pero la evidencia completa queda solo en la shortlist (las primeras
 * `TAMANO_SHORTLIST` de `todas`), el top y la descartada destacada. Las demás llevan
 * `normativa.evidencia: []` y `resultados: []` (sus puntajes siguen en `puntajes`).
 */
export function recortarEvidencia(resultado: ResultadoAnalisis): ResultadoAnalisis {
  const conservar = new Set([
    ...resultado.todas.slice(0, TAMANO_SHORTLIST).map((z) => z.zona),
    ...resultado.top.map((z) => z.zona),
    ...(resultado.explicacion.descartadaDestacada ? [resultado.explicacion.descartadaDestacada.zona] : []),
  ]);
  const sinEvidencia = <T extends { evidencia: unknown[] }>(r: T): T => ({ ...r, evidencia: [] });
  return {
    ...resultado,
    todas: resultado.todas.map((z) =>
      conservar.has(z.zona)
        ? z
        : { ...z, normativa: sinEvidencia(z.normativa), resultados: [] },
    ),
    descartadas: resultado.descartadas.map((d) =>
      conservar.has(d.zona) ? d : { ...d, normativa: sinEvidencia(d.normativa) },
    ),
  };
}

/** Zonas dentro del radio de la ubicación; si ninguna cae dentro, se ignora la ubicación y se evalúan todas. */
function acotarAlRadio(perfil: PerfilConUbicacion, zonas: Zona[]): { perfil: PerfilConUbicacion; zonas: Zona[] } {
  const enRadio = zonasEnRadio(perfil, zonas);
  if (enRadio.length > 0) return { perfil, zonas: enRadio };
  console.warn(`[analizar] sin zonas a ${perfil.ubicacion?.radioM} m de ${perfil.ubicacion?.referencia}: se ignora la ubicación`);
  const sinUbicacion = { ...perfil };
  delete sinUbicacion.ubicacion;
  return { perfil: sinUbicacion, zonas };
}
