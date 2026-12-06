import { FACTORES } from "@/lib/factores";
import type { FactorId, ResultadoAnalisis } from "@/lib/types";

/** Vector con todos los factores del catálogo: los que falten quedan en 0 (no aplican). */
export function completarPesos(vector: Partial<Record<FactorId, number>>): Record<FactorId, number> {
  return Object.fromEntries(FACTORES.map((f) => [f, vector[f] ?? 0])) as Record<FactorId, number>;
}

/**
 * Un resultado guardado antes de los 29 factores nuevos (plan B, data/mock) trae vectores de 7
 * factores, y el recorte de `analizar` solo manda los factores con peso. Los completa con 0, que es
 * lo que el motor de hoy pone en los factores que no aplican.
 */
export function completarVectores<R extends Omit<ResultadoAnalisis, "explicacion" | "deliberacion">>(resultado: R): R {
  const conPuntajes = <T extends { puntajes: Partial<Record<FactorId, number>> }>(z: T): T => ({ ...z, puntajes: completarPesos(z.puntajes) });
  const comparacion = resultado.comparacion;
  return {
    ...resultado,
    perfil: { ...resultado.perfil, pesos: completarPesos(resultado.perfil.pesos) },
    top: resultado.top.map(conPuntajes),
    todas: resultado.todas.map(conPuntajes),
    descartadas: resultado.descartadas.map(conPuntajes),
    ...(comparacion
      ? {
          comparacion: {
            ...comparacion,
            preferencia: {
              ...comparacion.preferencia,
              ...(comparacion.preferencia.mejor ? { mejor: conPuntajes(comparacion.preferencia.mejor) } : {}),
            },
            motor: { ...comparacion.motor, mejor: conPuntajes(comparacion.motor.mejor) },
          },
        }
      : {}),
  };
}
