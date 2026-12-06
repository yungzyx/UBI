import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { describe, expect, it } from "vitest";
import type { Zona } from "../../types";
import { calcularSello, evaluarNormativa, tablaUsos } from "..";
import { perfil } from "./fixture-usos";

const geo = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", "..", "data", "zonas.geojson"), "utf8")) as {
  features: Feature<Polygon | MultiPolygon, Omit<Zona, "geometria">>[];
};
const zonas: Zona[] = geo.features.map((f) => ({ ...f.properties, geometria: f.geometry }));

describe("filtro normativo con los datos reales de data/", () => {
  it("cada giro de la tabla da un resultado válido por zona, con fuente y razón", () => {
    for (const g of tablaUsos.giros) {
      const rs = evaluarNormativa(perfil(g.codigo), zonas);
      expect(rs).toHaveLength(zonas.length);
      for (const [i, r] of rs.entries()) {
        expect(r.zona).toBe(zonas[i].id);
        expect([0, 50, 100]).toContain(r.puntaje);
        expect(r.razon.length).toBeGreaterThan(0);
        expect(r.fuente[0].fecha).toMatch(/^\d{4}-\d{2}-\d{2}/);
        if (!zonas[i].zonaPRC) expect(r.permitido).toBe("ambiguo");
        if (r.permitido !== "ambiguo") expect(r.articulo).toBeTruthy();
      }
    }
  });

  it("hay zonas permitidas y descartadas para algún giro (momento whoa)", () => {
    const algunGiro = tablaUsos.giros.some((g) => {
      const rs = evaluarNormativa(perfil(g.codigo), zonas);
      return rs.some((r) => r.permitido === true) && rs.some((r) => r.permitido === false);
    });
    expect(algunGiro).toBe(true);
  });

  it("el sello por centroide coincide con el filtro de la zona", () => {
    for (const z of zonas.slice(0, 200)) {
      const sello = calcularSello({ zonaPRC: z.zonaPRC }, tablaUsos);
      for (const g of tablaUsos.giros) {
        const [r] = evaluarNormativa(perfil(g.codigo), [z]);
        expect(sello.girosPermitidos.includes(g.codigo)).toBe(r.permitido === true);
      }
    }
  });
});
