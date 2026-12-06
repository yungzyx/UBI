/** Percentil (0-100) de un valor en una lista ordenada; los empates cuentan la mitad. Lista vacía → 50. */
export function percentil(valor: number, ordenada: number[]): number {
  if (ordenada.length === 0) return 50;
  let menores = 0;
  let iguales = 0;
  for (const x of ordenada) {
    if (x < valor) menores++;
    else if (x === valor) iguales++;
  }
  return Math.round(((menores + iguales / 2) / ordenada.length) * 100);
}
