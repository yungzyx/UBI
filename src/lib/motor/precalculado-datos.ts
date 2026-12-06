import matrizJson from "../../../data/precalculado/factores-lugar.json";
import type { FactorId, ResultadoEvaluador } from "@/lib/types";
import { claveVariante, decodificar, type MatrizPrecalculada } from "./precalculado";

/** Matriz de `scripts/datos/precalcular-factores.ts` (ver `precalculado.ts`). */
export const MATRIZ_LUGAR = matrizJson as unknown as MatrizPrecalculada;

/** Resultado precalculado de un factor de lugar en una zona, o `undefined` si la zona no está en la matriz. */
export const desdeMatriz =
  (factor: FactorId) =>
  (clave: string, zona: string): ResultadoEvaluador | undefined =>
    decodificar(MATRIZ_LUGAR, claveVariante(factor, clave), zona);
