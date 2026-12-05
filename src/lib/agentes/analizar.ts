import type { Perfil, ResultadoAnalisis, ResultadoEvaluador, Zona, ZonaDescartada, ZonaRankeada } from "@/lib/types";
import type { ConfigDemo } from "./config";
import { explicar, type ResultadoExplicador } from "./explicador";
import { interpretar, type ResultadoInterprete } from "./interprete";
import type { LLM } from "./llm";

export type CalcularRanking = (
  perfil: Perfil,
  zonas: Zona[],
  resultados: ResultadoEvaluador[],
) => { top: ZonaRankeada[]; todas: ZonaRankeada[]; descartadas: ZonaDescartada[] };

export interface DependenciasAnalisis {
  llm: LLM | null;
  config?: ConfigDemo;
  obtenerZonas: () => Zona[] | Promise<Zona[]>;
  evaluar: (perfil: Perfil, zonas: Zona[]) => ResultadoEvaluador[] | Promise<ResultadoEvaluador[]>;
  calcularRanking: CalcularRanking;
}

export interface Analisis {
  resultado: ResultadoAnalisis;
  interprete: Omit<ResultadoInterprete, "perfil">;
  explicador: Omit<ResultadoExplicador, "explicacion">;
}

export async function analizar(texto: string, deps: DependenciasAnalisis): Promise<Analisis> {
  const { perfil, ...interprete } = await interpretar(texto, { llm: deps.llm, config: deps.config });
  const zonas = await deps.obtenerZonas();
  const resultados = await deps.evaluar(perfil, zonas);
  const { top, todas, descartadas } = deps.calcularRanking(perfil, zonas, resultados);
  const { explicacion, ...explicador } = await explicar({ perfil, top, descartadas, zonas }, { llm: deps.llm });
  return { resultado: { perfil, top, todas, descartadas, explicacion }, interprete, explicador };
}
