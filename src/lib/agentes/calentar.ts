import { COMUNAS_PREDETERMINADAS, comunaDeZona, type ComunaUBI } from "@/lib/comunas";
import type { DependenciasAnalisis } from "./analizar";
import { interpretarSinLLM } from "./interprete";

export interface Calentamiento {
  /** Cierto si esta instancia ya había corrido el motor: no se repite. */
  yaEstaba: boolean;
  ms: number;
  zonas: number;
}

// Un giro que está en el catálogo, para que Competencia calcule el entorno de cada zona (lo más caro en frío).
const TEXTO_CALENTAMIENTO = "Quiero abrir un restaurante";

/**
 * La primera búsqueda de una instancia nueva paga la carga de los datos y los cálculos que después
 * quedan guardados por zona (entorno de Competencia, vecindario de Demanda): en Vercel, ~19 s de motor
 * contra ~4 s en caliente. La página llama a esto al cargar: corre el motor una vez, sin LLM, sobre las
 * comunas predeterminadas, para que la búsqueda del usuario ya encuentre la instancia caliente.
 */
export function crearCalentador(deps: Pick<DependenciasAnalisis, "obtenerZonas" | "analizarZonas" | "config">) {
  let hecho: Omit<Calentamiento, "yaEstaba"> | undefined;
  return async (): Promise<Calentamiento> => {
    if (hecho) return { ...hecho, yaEstaba: true };
    const inicio = Date.now();
    const predeterminadas = new Set<ComunaUBI>(COMUNAS_PREDETERMINADAS);
    const zonas = (await deps.obtenerZonas()).filter((z) => predeterminadas.has(comunaDeZona(z.id)));
    deps.analizarZonas(interpretarSinLLM(TEXTO_CALENTAMIENTO, deps.config), zonas);
    hecho = { ms: Date.now() - inicio, zonas: zonas.length };
    return { ...hecho, yaEstaba: false };
  };
}
