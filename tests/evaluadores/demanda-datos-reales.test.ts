import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { describe, expect, it } from "vitest";
import type { Zona } from "@/lib/types";
import { MAPEO_PUBLICOS, evaluarDemanda, tablaDemanda } from "@/lib/evaluadores";
import { perfil } from "./fixture-demanda";

const geo = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "data", "zonas.geojson"), "utf8")) as {
  features: Feature<Polygon | MultiPolygon, Omit<Zona, "geometria">>[];
};
const zonas: Zona[] = geo.features.map((f) => ({ ...f.properties, geometria: f.geometry }));

describe("evaluador de Demanda con los datos reales de data/", () => {
  it("cada variable del mapeo está cargada en data/demanda-ine.json", () => {
    const cargadas = new Set(tablaDemanda.variables.map((v) => v.codigo));
    for (const codigos of Object.values(MAPEO_PUBLICOS)) for (const c of codigos) expect(cargadas).toContain(c);
  });

  it("puntajes en 0-100 con cifras reales y dispersión entre zonas", () => {
    for (const publico of Object.keys(MAPEO_PUBLICOS)) {
      const rs = evaluarDemanda(perfil([publico]), zonas);
      expect(rs).toHaveLength(zonas.length);
      for (const r of rs) {
        expect(r.puntaje).toBeGreaterThanOrEqual(0);
        expect(r.puntaje).toBeLessThanOrEqual(100);
        expect(r.evidencia[0].fuente.fecha).toMatch(/^\d{4}-\d{2}-\d{2}/);
      }
      const numericas = rs.filter((r) => typeof r.evidencia[0].valor === "number");
      expect(numericas.length).toBeGreaterThan(zonas.length / 2);
      expect(new Set(rs.map((r) => r.puntaje)).size).toBeGreaterThan(10);
    }
  }, 30_000); // recorre las 1.523 zonas una vez por público: ~5 s, más con la máquina cargada
});
