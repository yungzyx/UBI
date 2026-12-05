import { zonasMock } from "@/lib/mock";
import type { DependenciasAnalisis } from "./analizar";
import { CONFIG_DEMO } from "./config";
import { evaluarConMockEsqueleto } from "./evaluacion-mock";
import { crearLLM } from "./llm";
import { calcularRankingStub } from "./motor-stub";

export function dependenciasDemo(): DependenciasAnalisis {
  return {
    llm: crearLLM(),
    config: CONFIG_DEMO,
    obtenerZonas: () => zonasMock,
    evaluar: evaluarConMockEsqueleto,
    calcularRanking: calcularRankingStub,
  };
}
