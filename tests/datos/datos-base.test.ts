import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import usosJson from "../../data/prc-usos.json";
import demandaJson from "../../data/demanda-ine.json";

const zonas = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "data", "zonas.geojson"), "utf8")) as { features: Feature<Polygon | MultiPolygon, Record<string, unknown>>[] };

const propsZona = z.object({
  id: z.string().min(1),
  nombre: z.string().min(1).optional(),
  centroide: z.tuple([z.number(), z.number()]),
  zonaPRC: z.string().min(1).optional(),
});

describe("data/zonas.geojson", () => {
  it("cada feature es una Zona válida con id único", () => {
    const ids = new Set<string>();
    for (const f of zonas.features) {
      expect(["Polygon", "MultiPolygon"]).toContain(f.geometry.type);
      const p = propsZona.parse(f.properties);
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
      const [lng, lat] = p.centroide;
      expect(lng).toBeGreaterThan(-70.66);
      expect(lng).toBeLessThan(-70.56);
      expect(lat).toBeGreaterThan(-33.46);
      expect(lat).toBeLessThan(-33.40);
    }
    expect(zonas.features.length).toBeGreaterThan(800);
  });

  it("toda zonaPRC asignada tiene sus usos en prc-usos.json", () => {
    const codigos = new Set(usosJson.zonas.map((z) => z.codigo));
    for (const f of zonas.features) {
      const zonaPRC = f.properties.zonaPRC as string | undefined;
      if (zonaPRC) expect(codigos).toContain(zonaPRC);
    }
  });

  it("la zona whoa (Dr. Manuel Barros Borgoño 252) es UpR y Er y prohíbe restaurantes", () => {
    const f = zonas.features.find((f) => turf.booleanPointInPolygon([-70.6178, -33.4311], f));
    expect(f?.properties.zonaPRC).toBe("UpR y Er");
    const regla = usosJson.zonas.find((z) => z.codigo === "UpR y Er")?.usos.find((u) => u.giro === "restaurante");
    expect(regla?.permitido).toBe(false);
    expect(regla?.articulo).toBe("Art. 6.2.14, cuadro 34");
  });

  it("hay zonas con restaurante permitido para armar el top 3", () => {
    const permitidas = new Set(
      usosJson.zonas.filter((z) => z.usos.some((u) => u.giro === "restaurante" && u.permitido === true)).map((z) => z.codigo),
    );
    const n = zonas.features.filter((f) => permitidas.has(f.properties.zonaPRC as string)).length;
    expect(n).toBeGreaterThan(100);
  });
});

describe("data/prc-usos.json", () => {
  it("cada regla permitida o prohibida cita su artículo y usa giros declarados", () => {
    const giros = new Set(usosJson.giros.map((g) => g.codigo));
    for (const zona of usosJson.zonas) {
      for (const u of zona.usos) {
        expect(giros).toContain(u.giro);
        if (typeof u.permitido === "boolean") expect(u.articulo).toMatch(/^Art\. 6\.2\.\d+, cuadro \d+$/);
      }
    }
  });
});

describe("data/demanda-ine.json", () => {
  it("cubre exactamente las zonas de zonas.geojson con variables declaradas", () => {
    const ids = new Set(zonas.features.map((f) => f.properties.id as string));
    const variables = new Set(demandaJson.variables.map((v) => v.codigo));
    expect(demandaJson.zonas.length).toBe(ids.size);
    for (const fila of demandaJson.zonas) {
      expect(ids.has(fila.zona)).toBe(true);
      for (const [k, v] of Object.entries(fila.valores)) {
        expect(variables).toContain(k);
        expect(v).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
