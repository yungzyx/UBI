import { describe, expect, it } from "vitest";
import {
  CATALOGO_FACTORES,
  DESCRIPCION_FACTOR,
  ETIQUETA_FACTOR,
  FACTORES,
  FACTORES_BASE,
  pesosIguales,
} from "@/lib/factores";

describe("catálogo de factores (diseño 2026-12-06: 29 factores nuevos)", () => {
  it("tiene 36 factores: los 7 de siempre primero, en el mismo orden", () => {
    expect(FACTORES).toHaveLength(36);
    expect(FACTORES.slice(0, 7)).toEqual(FACTORES_BASE);
    expect(FACTORES_BASE).toEqual([
      "demanda",
      "atractores",
      "competencia",
      "costo",
      "acceso_metro",
      "acceso_buses",
      "acceso_vehicular",
    ]);
  });

  it("cada factor dice qué incluye y a qué negocios le sirve, con nombre único", () => {
    for (const f of FACTORES) {
      const ficha = CATALOGO_FACTORES[f];
      expect(ficha.nombre, f).toBeTruthy();
      expect(ficha.pregunta, f).toBeTruthy();
      expect(ficha.fuente, f).toBeTruthy();
      expect(ficha.incluye.length, f).toBeGreaterThan(0);
      expect(ficha.sirveA.length, f).toBeGreaterThan(0);
    }
    expect(new Set(FACTORES.map((f) => CATALOGO_FACTORES[f].nombre)).size).toBe(36);
  });

  it("las etiquetas y descripciones salen del catálogo, con los nombres descriptivos", () => {
    expect(ETIQUETA_FACTOR.acceso_buses).toBe("Llegar en micro");
    expect(ETIQUETA_FACTOR.demanda).toBe("Tu público vive cerca");
    expect(ETIQUETA_FACTOR.salud).toBe("Centros de salud");
    expect(DESCRIPCION_FACTOR.salud).toBe(CATALOGO_FACTORES.salud.pregunta);
  });

  it("el respaldo sin IA reparte el peso solo entre los 7 de siempre", () => {
    const p = pesosIguales();
    expect(FACTORES.reduce((s, f) => s + p[f], 0)).toBeCloseTo(1, 9);
    for (const f of FACTORES_BASE) expect(p[f]).toBeGreaterThan(0);
    for (const f of FACTORES.slice(7)) expect(p[f]).toBe(0);
  });
});
