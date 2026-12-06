import { describe, expect, it } from "vitest";
import type { Perfil } from "@/lib/types";
import { zonasDeComuna } from "@/lib/zonas";
import { evaluadoresEntorno } from "@/lib/evaluadores/factores-entorno";
import { evaluadoresLugares } from "@/lib/evaluadores/factores-lugares";

// Humo con datos reales: 150 zonas de Providencia, para cada factor nuevo con datos en la comuna.
describe("factores nuevos con datos reales (Providencia)", () => {
  const zonas = zonasDeComuna("providencia").slice(0, 150);
  const perfil = {} as Perfil;
  const evaluadores = { ...evaluadoresLugares, ...evaluadoresEntorno };

  for (const [factor, evaluar] of Object.entries(evaluadores)) {
    it(`${factor}: una respuesta por zona, casi todas con dato y puntajes distintos`, () => {
      const r = evaluar(perfil, zonas);
      expect(r).toHaveLength(zonas.length);
      expect(r.every((x) => x.dimension === factor && x.puntaje >= 0 && x.puntaje <= 100)).toBe(true);
      const conDato = r.filter((x) => !x.sinDato);
      // Arriendo por m² depende de avisos (una muestra de ~80 por comuna): basta con que haya algunos.
      expect(conDato.length).toBeGreaterThan(factor === "arriendo_m2" ? 10 : zonas.length * 0.75);
      expect(new Set(conDato.map((x) => x.puntaje)).size).toBeGreaterThan(1);
    });
  }
});
