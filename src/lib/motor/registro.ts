import type {
  Evaluador,
  FactorId,
  Perfil,
  ResultadoEvaluador,
  ResultadoNormativa,
  Zona,
} from "@/lib/types";
import {
  evaluarAccesoBuses,
  evaluarAccesoMetro,
  evaluarAccesoVehicular,
  evaluarAtractores,
  evaluarCompetencia,
  evaluarCosto,
  evaluarDemanda,
} from "@/lib/evaluadores";
import { FACTORES } from "@/lib/factores";
import { evaluarNormativa } from "@/lib/normativa";

/**
 * Evaluador de la normativa: es un `Evaluador`, pero promete `ResultadoNormativa`
 * (permitido, razon, articulo), que el motor usa como filtro duro.
 */
export type EvaluadorNormativa = (perfil: Perfil, zonas: Zona[]) => ResultadoNormativa[];

export type RegistroEvaluadores = Record<FactorId, Evaluador> & {
  normativa: EvaluadorNormativa;
};

/**
 * Registro de evaluadores del motor, todos reales: normativa (src/lib/normativa/) y un evaluador
 * por factor del catálogo (src/lib/evaluadores/).
 */
export const evaluadores: RegistroEvaluadores = {
  normativa: evaluarNormativa,
  demanda: evaluarDemanda,
  atractores: evaluarAtractores,
  competencia: evaluarCompetencia,
  costo: evaluarCosto,
  acceso_metro: evaluarAccesoMetro,
  acceso_buses: evaluarAccesoBuses,
  acceso_vehicular: evaluarAccesoVehicular,
};

/**
 * Corre la normativa y los evaluadores de los factores que aplican al perfil (peso > 0) y entrega
 * los resultados listos para `calcularRanking`, en orden fijo (normativa primero, luego `FACTORES`).
 *
 * Si un factor lanza un error, el análisis sigue sin él (el motor reparte su peso entre los
 * presentes) y el error queda en el log. Si falla Normativa, el error se propaga: sin normativa no
 * se puede recomendar ninguna zona, y /api/analizar pasa al plan B.
 */
export function evaluarZonas(
  perfil: Perfil,
  zonas: Zona[],
  registro: RegistroEvaluadores = evaluadores,
): ResultadoEvaluador[] {
  const normativa: ResultadoEvaluador[] = registro.normativa(perfil, zonas);
  return normativa.concat(
    FACTORES.filter((factor) => (perfil.pesos[factor] ?? 0) > 0).flatMap((factor) => {
      try {
        return registro[factor](perfil, zonas);
      } catch (error) {
        console.error(`[motor] el factor ${factor} falló; se analiza sin él`, error);
        return [];
      }
    }),
  );
}
