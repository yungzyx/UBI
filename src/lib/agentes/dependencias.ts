import { zonasMock } from "@/lib/mock";
import type { DependenciasAnalisis } from "./analizar";
import { CONFIG_DEMO } from "./config";
import { crearLLM } from "./llm";
import { analizarZonasStub } from "./motor-stub";

export function dependenciasDemo(): DependenciasAnalisis {
  return {
    llm: crearLLM(),
    config: CONFIG_DEMO,
    obtenerZonas: () => zonasMock,
    analizarZonas: analizarZonasStub,
  };
}
