import * as turf from "@turf/turf";
import type { FeatureCollection, MultiPolygon } from "geojson";
import { describe, expect, it } from "vitest";
import limite from "@data/osm/limite.json";
import { buscarLugar, LUGARES, resolverComuna, resolverUbicacion } from "@/lib/agentes/lugares";

const limites = limite as FeatureCollection<MultiPolygon, { nombre: string; comuna: string }>;
const contorno = (comuna: string) => limites.features.find((f) => f.properties.comuna === comuna)!;
const dentroDe = (comuna: string, lat: number, lng: number) => turf.booleanPointInPolygon(turf.point([lng, lat]), contorno(comuna));

describe("gazetteer de La Florida", () => {
  it.each([
    ["Quiero un café cerca del Metro Los Quillayes", "Metro Los Quillayes"],
    ["a pasos del metro Bellavista de La Florida", "Metro Bellavista de La Florida"],
    ["cerca de la estacion de metro Santa Julia", "Metro Santa Julia"],
    ["dentro del Mall Plaza Vespucio", "Mall Plaza Vespucio"],
    ["cerca del mall vespucio", "Mall Plaza Vespucio"],
    ["por Lo Cañas", "Lo Cañas"],
  ])("«%s» → %s, dentro de La Florida", (texto, nombre) => {
    const lugar = buscarLugar(texto);
    expect(lugar?.nombre).toBe(nombre);
    expect(lugar?.comuna).toBe("la-florida");
    expect(dentroDe("la-florida", lugar!.lat, lugar!.lng)).toBe(true);
  });

  it("resolverUbicacion da coordenadas en La Florida", () => {
    for (const texto of ["cerca del metro Los Quillayes", "cerca de Mall Plaza Vespucio"]) {
      const u = resolverUbicacion(texto)!;
      expect(u.radioM).toBe(800);
      expect(dentroDe("la-florida", u.lat, u.lng)).toBe(true);
      expect(dentroDe("providencia", u.lat, u.lng)).toBe(false);
    }
  });

  it("cada lugar de La Florida trae fuente OSM con fecha", () => {
    const propios = LUGARES.filter((l) => l.comuna === "la-florida");
    expect(propios.length).toBeGreaterThan(20);
    expect(propios.some((l) => l.tipo === "metro")).toBe(true);
    expect(propios.some((l) => l.tipo === "barrio")).toBe(true);
    for (const l of propios) {
      expect(l.fuente.nombre).toMatch(/OpenStreetMap/);
      expect(l.fuente.fecha).toMatch(/^\d{4}-\d{2}-\d{2}/);
    }
  });
});

describe("resolverComuna con La Florida", () => {
  it.each([
    ["Quiero abrir un café en La Florida", "la-florida"],
    ["en LA FLORIDA", "la-florida"],
    ["entre Ñuñoa y La Florida", "nunoa"],
    ["entre La Florida y Las Condes", "la-florida"],
  ])("«%s» → %s", (texto, comuna) => {
    expect(resolverComuna(texto)).toBe(comuna);
  });
});
