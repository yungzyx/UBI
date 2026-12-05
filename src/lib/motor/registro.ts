import type {
  Dimension,
  DimensionPonderada,
  Evaluador,
  Perfil,
  ResultadoEvaluador,
  ResultadoNormativa,
  Zona,
} from "@/lib/types";
import { crearEvaluadorMock, crearEvaluadorNormativaMock } from "./evaluadores-mock";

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
 * Registro de evaluadores del motor, uno por dimensión. Hoy apunta a los mocks; para
 * pasar a los evaluadores reales de UBIA-11 (src/lib/evaluadores/ y src/lib/normativa/)
 * se cambia la línea de cada dimensión.
 */
export const evaluadores: RegistroEvaluadores = {
  normativa: crearEvaluadorNormativaMock(),
  demanda: crearEvaluadorMock("demanda"),
  competencia: crearEvaluadorMock("competencia"),
  costo: crearEvaluadorMock("costo"),
  accesibilidad: crearEvaluadorMock("accesibilidad"),
};

/**
 * Corre cada evaluador del registro sobre las zonas y entrega los resultados listos para
 * `calcularRanking`, en orden fijo de dimensión (normativa primero).
 */
export function evaluarZonas(
  perfil: Perfil,
  zonas: Zona[],
  registro: RegistroEvaluadores = evaluadores,
): ResultadoEvaluador[] {
  return DIMENSIONES.flatMap((dimension) => registro[dimension](perfil, zonas));
}
