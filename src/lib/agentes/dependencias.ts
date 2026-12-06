import { analizarZonas } from "@/lib/motor";
import { zonasProvidencia } from "@/lib/zonas";
import type { DependenciasAnalisis } from "./analizar";
import { CONFIG_DEMO } from "./config";
import { crearLLM } from "./llm";

export function dependenciasDemo(): DependenciasAnalisis {
  return {
    llm: crearLLM(),
    config: CONFIG_DEMO,
    obtenerZonas: zonasProvidencia,
    analizarZonas,
  };
}
