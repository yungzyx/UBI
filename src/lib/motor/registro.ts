import type {
  Evaluador,
  FactorId,
  Perfil,
  ResultadoEvaluador,
  ResultadoNormativa,
  Zona,
} from "@/lib/types";
import {
  evaluarAccesoBusesGtfs,
  evaluarAccesoMetroGtfs,
  evaluarAccesoVehicular,
  evaluarAtractores,
  evaluarCompetenciaOsm,
  evaluarCostoSii,
  evaluarDemandaCenso,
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
 * por factor del catálogo (src/lib/evaluadores/). Demanda (Censo 2024 por manzana), competencia (OSM
 * con efecto de aglomeración), metro y buses (GTFS DTPM con frecuencias) y costo (valor de suelo SII)
 * son los de UBIA-9; atractores y acceso vehicular, los de OSM.
 */
export const evaluadores: RegistroEvaluadores = {
  normativa: evaluarNormativa,
  demanda: evaluarDemandaCenso,
  atractores: evaluarAtractores,
  competencia: evaluarCompetenciaOsm,
  costo: evaluarCostoSii,
  acceso_metro: evaluarAccesoMetroGtfs,
  acceso_buses: evaluarAccesoBusesGtfs,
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
