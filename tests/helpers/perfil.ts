import { FACTORES } from "@/lib/factores";
import type { FactorId, FactoresPerfil } from "@/lib/types";

/** Pesos completos del catálogo: los que no se nombran quedan en 0 (no aplican). */
export function pesosCon(pesos: Partial<Record<FactorId, number>>): Record<FactorId, number> {
  return Object.fromEntries(FACTORES.map((f) => [f, pesos[f] ?? 0])) as Record<FactorId, number>;
}

/** Vector de puntajes completo (0 en los factores que no se nombran). */
export const puntajesCon = pesosCon;

export function factoresDePrueba(giroNormativa: string | undefined = "restaurante"): FactoresPerfil {
  return { parametros: {}, justificacion: {}, ...(giroNormativa ? { giroNormativa } : {}), origen: "llm" };
}
