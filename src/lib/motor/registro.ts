import type {
  Dimension,
  DimensionPonderada,
  Evaluador,
  Perfil,
  ResultadoEvaluador,
  ResultadoNormativa,
  Zona,
} from "@/lib/types";
import { evaluarAccesibilidad, evaluarCompetencia, evaluarCosto, evaluarDemanda } from "@/lib/evaluadores";
import { evaluarNormativa } from "@/lib/normativa";

/**
 * Evaluador de la normativa: es un `Evaluador`, pero promete `ResultadoNormativa`
 * (permitido, razon, articulo), que el motor usa como filtro duro.
 */
export type EvaluadorNormativa = (perfil: Perfil, zonas: Zona[]) => ResultadoNormativa[];

export type RegistroEvaluadores = Record<DimensionPonderada, Evaluador> & {
  normativa: EvaluadorNormativa;
};

export const DIMENSIONES: readonly Dimension[] = [
  "normativa",
  "demanda",
  "competencia",
  "costo",
  "accesibilidad",
];

/**
 * Registro de evaluadores del motor, uno por dimensión, todos reales: normativa
 * (src/lib/normativa/) y los cuatro departamentos (src/lib/evaluadores/).
 */
export const evaluadores: RegistroEvaluadores = {
  normativa: evaluarNormativa,
  demanda: evaluarDemanda,
  competencia: evaluarCompetencia,
  costo: evaluarCosto,
  accesibilidad: evaluarAccesibilidad,
};

/**
 * Corre cada evaluador del registro sobre las zonas y entrega los resultados listos para
 * `calcularRanking`, en orden fijo de dimensión (normativa primero).
 *
 * Si un departamento ponderado lanza un error, el análisis sigue sin esa dimensión (el motor
 * reparte su peso entre las presentes) y el error queda en el log. Si falla Normativa, el error
 * se propaga: sin normativa no se puede recomendar ninguna zona, y /api/analizar pasa al plan B.
 */
export function evaluarZonas(
  perfil: Perfil,
  zonas: Zona[],
  registro: RegistroEvaluadores = evaluadores,
): ResultadoEvaluador[] {
  return DIMENSIONES.flatMap((dimension) => {
    if (dimension === "normativa") return registro.normativa(perfil, zonas);
    try {
      return registro[dimension](perfil, zonas);
    } catch (error) {
      console.error(`[motor] el departamento ${dimension} falló; se analiza sin él`, error);
      return [];
    }
  });
}
