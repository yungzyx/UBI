import { describe, expect, it } from "vitest";
import { percentil } from "@/lib/evaluadores/percentil";

/** Definición de referencia: recorre toda la lista. Los empates cuentan la mitad. */
function percentilLento(valor: number, lista: number[]): number {
  if (lista.length === 0) return 50;
  let menores = 0;
  let iguales = 0;
  for (const x of lista) {
    if (x < valor) menores++;
    else if (x === valor) iguales++;
  }
  return Math.round(((menores + iguales / 2) / lista.length) * 100);
}

// Generador determinista (LCG): el test no depende de Math.random.
function azar(semilla: number): () => number {
  let s = semilla;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

describe("percentil", () => {
  it("lista vacía → 50", () => {
    expect(percentil(3, [])).toBe(50);
  });

  it("bordes y empates", () => {
    const lista = [1, 2, 2, 2, 5, 9];
    expect(percentil(0, lista)).toBe(0); // bajo el mínimo
    expect(percentil(10, lista)).toBe(100); // sobre el máximo
    expect(percentil(2, lista)).toBe(Math.round(((1 + 3 / 2) / 6) * 100)); // 3 empates cuentan la mitad
    expect(percentil(3, lista)).toBe(Math.round((4 / 6) * 100)); // valor que no está en la lista
    expect(percentil(1, [1])).toBe(50);
  });

  it("da lo mismo que recorrer toda la lista, con empates y decimales", () => {
    const r = azar(7);
    for (let caso = 0; caso < 200; caso++) {
      const n = 1 + Math.floor(r() * 60);
      const enteros = r() < 0.5;
      const lista = Array.from({ length: n }, () => (enteros ? Math.floor(r() * 12) : r() * 100)).sort((a, b) => a - b);
      const valores = [...lista, -1, 1000, lista[0] - 0.5, lista[n - 1] + 0.5, 5.5];
      for (const v of valores) expect(percentil(v, lista)).toBe(percentilLento(v, lista));
    }
  });

  // Demanda llama a percentil por cada zona y público contra una lista con un valor por manzana de
  // todas las comunas cargadas: recorrerla entera cada vez costaba ~12 s por análisis en producción.
  it("no recorre la lista entera: 20.000 consultas sobre 100.000 valores en menos de 0,5 s", () => {
    const r = azar(11);
    const lista = Array.from({ length: 100_000 }, () => Math.floor(r() * 5000)).sort((a, b) => a - b);
    const inicio = performance.now();
    let suma = 0;
    for (let i = 0; i < 20_000; i++) suma += percentil(Math.floor(r() * 5000), lista);
    expect(suma).toBeGreaterThan(0);
    expect(performance.now() - inicio).toBeLessThan(500);
  });
});
