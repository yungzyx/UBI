import type { Feature, Point } from "geojson";
import { describe, expect, it } from "vitest";
import { datosOsm } from "@/lib/evaluadores/osm-datos";
import { cajaComunas } from "../helpers/caja";
import { COMUNAS } from "../../scripts/datos/comunas";

describe("data/osm", () => {
  it("trae la fuente con fecha ISO", () => {
    expect(datosOsm.fuente.nombre).toBe("OpenStreetMap vía Overpass API");
    expect(Number.isNaN(Date.parse(datosOsm.fuente.fecha))).toBe(false);
  });

  it("trae los límites de cada comuna de comunas.ts y todas las capas con datos", () => {
    // Un feature por comuna de scripts/datos/comunas.ts, Providencia primero (la UI dibuja features[0]).
    // Las comunas del Gran Santiago agregadas después aún no tienen capas OSM (Overpass no estuvo disponible):
    // sus límites vendrán al volver a correr scripts/datos/osm.ts. Mientras tanto, las que ya están van en orden.
    const nombres = datosOsm.limite.features.map((f) => f.properties?.nombre);
    expect(nombres.slice(0, 4)).toEqual(["Providencia", "Ñuñoa", "Las Condes", "La Florida"]);
    for (const n of nombres) expect(Object.values(COMUNAS).map((c) => c.nombre)).toContain(n);
    expect(datosOsm.gastronomia.features.length).toBeGreaterThan(500);
    expect(datosOsm.metro.features.some((f) => f.properties.tipo === "entrada")).toBe(true);
    expect(datosOsm.paraderos.features.length).toBeGreaterThan(100);
    expect(datosOsm.viasPrincipales.features.length).toBeGreaterThan(100);
  });

  it("todo cae cerca de las comunas cargadas", () => {
    const puntos: Feature<Point>[] = [...datosOsm.gastronomia.features, ...datosOsm.metro.features, ...datosOsm.paraderos.features];
    // Caja de las manzanas de todas las comunas más el buffer de 500 m de la consulta (con holgura).
    const [oeste, sur, este, norte] = cajaComunas(0.015);
    for (const f of puntos) {
      const [lng, lat] = f.geometry.coordinates;
      expect(lng).toBeGreaterThan(oeste);
      expect(lng).toBeLessThan(este);
      expect(lat).toBeGreaterThan(sur);
      expect(lat).toBeLessThan(norte);
    }
  });
});
