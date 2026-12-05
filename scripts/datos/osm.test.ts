import type { Feature, Point } from "geojson";
import { describe, expect, it } from "vitest";
import { datosOsm } from "@/lib/evaluadores/osm-datos";

describe("data/osm", () => {
  it("trae la fuente con fecha ISO", () => {
    expect(datosOsm.fuente.nombre).toBe("OpenStreetMap vía Overpass API");
    expect(Number.isNaN(Date.parse(datosOsm.fuente.fecha))).toBe(false);
  });

  it("trae el límite de Providencia y todas las capas con datos", () => {
    expect(datosOsm.limite.features).toHaveLength(1);
    expect(datosOsm.limite.features[0].properties?.nombre).toBe("Providencia");
    expect(datosOsm.gastronomia.features.length).toBeGreaterThan(500);
    expect(datosOsm.metro.features.some((f) => f.properties.tipo === "entrada")).toBe(true);
    expect(datosOsm.paraderos.features.length).toBeGreaterThan(100);
    expect(datosOsm.viasPrincipales.features.length).toBeGreaterThan(100);
  });

  it("todo cae cerca de Providencia", () => {
    const puntos: Feature<Point>[] = [...datosOsm.gastronomia.features, ...datosOsm.metro.features, ...datosOsm.paraderos.features];
    for (const f of puntos) {
      const [lng, lat] = f.geometry.coordinates;
      expect(lng).toBeGreaterThan(-70.65);
      expect(lng).toBeLessThan(-70.57);
      expect(lat).toBeGreaterThan(-33.46);
      expect(lat).toBeLessThan(-33.40);
    }
  });
});
