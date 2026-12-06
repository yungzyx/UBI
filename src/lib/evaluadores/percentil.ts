/**
 * Percentil (0-100) de un valor en una lista ordenada de menor a mayor; los empates cuentan la mitad.
 * Lista vacía → 50. Busca por bisección: Demanda la llama por cada zona y público contra una lista con
 * un valor por manzana de todas las comunas, y recorrerla entera costaba ~12 s por análisis.
 */
export function percentil(valor: number, ordenada: number[]): number {
  if (ordenada.length === 0) return 50;
  const menores = primerIndice(ordenada, (x) => x >= valor);
  const iguales = primerIndice(ordenada, (x) => x > valor) - menores;
  return Math.round(((menores + iguales / 2) / ordenada.length) * 100);
}

/** Primer índice de la lista ordenada que cumple `desde` (falso para un prefijo, cierto para el resto); el largo si ninguno. */
function primerIndice(ordenada: number[], desde: (x: number) => boolean): number {
  let lo = 0;
  let hi = ordenada.length;
  while (lo < hi) {
    const medio = (lo + hi) >>> 1;
    if (desde(ordenada[medio])) hi = medio;
    else lo = medio + 1;
  }
  return lo;
}
