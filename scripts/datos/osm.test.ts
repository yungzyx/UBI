import type { Feature, Point } from "geojson";
import { describe, expect, it } from "vitest";
import { datosOsm } from "@/lib/evaluadores/osm-datos";

describe("data/osm", () => {
  it("trae la fuente con fecha ISO", () => {
    expect(datosOsm.fuente.nombre).toBe("OpenStreetMap vía Overpass API");
    expect(Number.isNaN(Date.parse(datosOsm.fuente.fecha))).toBe(false);
  });

  it("trae los límites de Providencia y Ñuñoa y todas las capas con datos", () => {
    // Un feature por comuna de scripts/datos/comunas.ts, Providencia primero (la UI dibuja features[0]).
    expect(datosOsm.limite.features.map((f) => f.properties?.nombre)).toEqual(["Providencia", "Ñuñoa"]);
    expect(datosOsm.gastronomia.features.length).toBeGreaterThan(500);
    expect(datosOsm.metro.features.some((f) => f.properties.tipo === "entrada")).toBe(true);
    expect(datosOsm.paraderos.features.length).toBeGreaterThan(100);
    expect(datosOsm.viasPrincipales.features.length).toBeGreaterThan(100);
  });

  it("todo cae cerca de Providencia o Ñuñoa", () => {
    const puntos: Feature<Point>[] = [...datosOsm.gastronomia.features, ...datosOsm.metro.features, ...datosOsm.paraderos.features];
    for (const f of puntos) {
      const [lng, lat] = f.geometry.coordinates;
      expect(lng).toBeGreaterThan(-70.65);
      // Caja de la unión Providencia + Ñuñoa más el buffer de 500 m (antes solo Providencia: -70.57 / -33.46).
      expect(lng).toBeLessThan(-70.55);
      expect(lat).toBeGreaterThan(-33.49);
      expect(lat).toBeLessThan(-33.40);
    }
  });
});
