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
  const { perfil, ...interprete } = await interpretar(texto, { llm: deps.llm, config: deps.config });
  const zonas = await deps.obtenerZonas();
  const { top, todas, descartadas } = deps.analizarZonas(perfil, zonas);
  const { explicacion, ...explicador } = await explicar({ perfil, top, descartadas, zonas }, { llm: deps.llm });
  return { resultado: { perfil, zonas, top, todas, descartadas, explicacion }, interprete, explicador };
}
