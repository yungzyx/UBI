import { factoresDePrueba, pesosCon } from "../../../../tests/helpers/perfil";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { describe, expect, it } from "vitest";
import { zonasMock } from "../../mock";
import type { Evaluador, Perfil, ResultadoEvaluador, Zona } from "../../types";

const perfil = (): Perfil => ({
  giro: "restaurante",
  descripcionGiro: "Restaurante",
  publicoObjetivo: [],
  pesos: pesosCon({ demanda: 0.25, competencia: 0.25, costo: 0.25, acceso_metro: 0.25 }),
  factores: factoresDePrueba(),
  textoOriginal: "humo",
});

/** Zonas reales de data/zonas.geojson si ya están en el repo; si no, null. */
export function zonasReales(): Zona[] | null {
  const ruta = join(process.cwd(), "data", "zonas.geojson");
  if (!existsSync(ruta)) return null;
  const fc = JSON.parse(readFileSync(ruta, "utf8")) as { features: Feature<Polygon | MultiPolygon, Zona>[] };
  return fc.features.map((f) => ({ ...f.properties, geometria: f.geometry }));
}

export function verificarResultados(resultados: ResultadoEvaluador[], zonas: Zona[], dimension: string) {
  expect(resultados.map((r) => r.zona)).toEqual(zonas.map((z) => z.id));
  for (const r of resultados) {
    expect(r.dimension).toBe(dimension);
    expect(Number.isFinite(r.puntaje)).toBe(true);
    expect(r.puntaje).toBeGreaterThanOrEqual(0);
    expect(r.puntaje).toBeLessThanOrEqual(100);
    expect(r.fuente.length).toBeGreaterThan(0);
    expect(r.evidencia.length).toBeGreaterThan(0);
    for (const e of r.evidencia) {
      expect(e.fuente.nombre).toBe("OpenStreetMap vía Overpass API");
      expect(Number.isNaN(Date.parse(e.fuente.fecha))).toBe(false);
    }
  }
}

export function humoOsm(nombre: string, evaluador: Evaluador, dimension: string, ajustar: (p: Perfil) => Perfil = (p) => p) {
  describe(`humo ${nombre} con data/osm`, () => {
    it("puntúa 0-100 todas las zonas mock con Fuente en la evidencia", () => {
      verificarResultados(evaluador(ajustar(perfil()), zonasMock), zonasMock, dimension);
    });

    const reales = zonasReales();
    it.runIf(reales)("puntúa las zonas reales de data/zonas.geojson en menos de 3 s", () => {
      const inicio = performance.now();
      const resultados = evaluador(ajustar(perfil()), reales!);
      expect(performance.now() - inicio).toBeLessThan(3000);
      verificarResultados(resultados, reales!, dimension);
    });
  });
}
