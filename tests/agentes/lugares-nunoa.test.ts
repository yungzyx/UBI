import * as turf from "@turf/turf";
import type { FeatureCollection, MultiPolygon } from "geojson";
import { describe, expect, it } from "vitest";
import limite from "@data/osm/limite.json";
import { buscarLugar, LUGARES, resolverComuna, resolverUbicacion } from "@/lib/agentes/lugares";

const limites = limite as FeatureCollection<MultiPolygon, { nombre: string; comuna: string }>;
const contorno = (comuna: string) => limites.features.find((f) => f.properties.comuna === comuna)!;
const dentroDe = (comuna: string, lat: number, lng: number) => turf.booleanPointInPolygon(turf.point([lng, lat]), contorno(comuna));

describe("gazetteer de Ñuñoa", () => {
  it.each([
    ["Quiero un café cerca de Plaza Ñuñoa", "Plaza Ñuñoa"],
    ["cerca del metro Ñuñoa", "Metro Ñuñoa"],
    ["cerca del metro Nunoa", "Metro Ñuñoa"],
    ["al lado del Estadio Nacional", "Estadio Nacional Julio Martínez Prádanos"],
    ["en la Villa Olímpica", "Villa Olímpica"],
    ["frente al Parque Juan XXIII", "Parque Juan XXIII"],
    ["por Plaza Egaña", "Plaza Egaña"],
    ["a pasos del metro Plaza Egaña", "Metro Plaza Egaña"],
  ])("«%s» → %s, dentro de Ñuñoa", (texto, nombre) => {
    const lugar = buscarLugar(texto);
    expect(lugar?.nombre).toBe(nombre);
    expect(lugar?.comuna).toBe("nunoa");
    expect(dentroDe("nunoa", lugar!.lat, lugar!.lng)).toBe(true);
  });

  it("resolverUbicacion da coordenadas en Ñuñoa", () => {
    for (const texto of ["cerca de Plaza Ñuñoa", "cerca del metro Ñuñoa"]) {
      const u = resolverUbicacion(texto)!;
      expect(u.radioM).toBe(800);
      expect(dentroDe("nunoa", u.lat, u.lng)).toBe(true);
      expect(dentroDe("providencia", u.lat, u.lng)).toBe(false);
    }
  });

  it("cada lugar de Ñuñoa trae fuente OSM con fecha", () => {
    const propios = LUGARES.filter((l) => l.comuna === "nunoa");
    expect(propios.length).toBeGreaterThan(20);
    expect(propios.some((l) => l.tipo === "metro")).toBe(true);
    expect(propios.some((l) => l.tipo === "barrio")).toBe(true);
    for (const l of propios) {
      expect(l.fuente.nombre).toMatch(/OpenStreetMap/);
      expect(l.fuente.fecha).toMatch(/^\d{4}-\d{2}-\d{2}/);
    }
  });

  it("cada estación de Metro aparece una sola vez entre ambas comunas", () => {
    const estaciones = LUGARES.filter((l) => l.tipo === "metro").map((l) => l.nombre);
    expect(new Set(estaciones).size).toBe(estaciones.length);
    const ids = LUGARES.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("ningún alias pertenece a dos lugares (entre ambas comunas)", () => {
    const alias = LUGARES.flatMap((l) => l.alias);
    expect(new Set(alias).size).toBe(alias.length);
  });
});

describe("Providencia sigue resolviendo igual", () => {
  it.each([
    ["Quiero un restaurante cerca del Metro Manuel Montt", "Metro Manuel Montt"],
    ["cerca de la estacion de metro Los Leones", "Metro Los Leones"],
    ["en el barrio Barros Borgoño", "Barrio Barros Borgoño"],
    ["por Plaza Italia", "Plaza Baquedano"],
  ])("«%s» → %s, en Providencia", (texto, nombre) => {
    const lugar = buscarLugar(texto);
    expect(lugar?.nombre).toBe(nombre);
    expect(lugar?.comuna).toBe("providencia");
  });
});

describe("resolverComuna", () => {
  it.each([
    ["Quiero abrir un café en Ñuñoa", "nunoa"],
    ["en nunoa", "nunoa"],
    ["NUÑOA centro", "nunoa"],
    ["ñuñoa", "nunoa"],
    ["Nuñoa", "nunoa"],
    ["una botillería en Providencia", "providencia"],
    ["PROVIDENCIA", "providencia"],
    ["entre Providencia y Ñuñoa", "providencia"],
    ["entre Ñuñoa y Providencia", "nunoa"],
  ])("«%s» → %s", (texto, comuna) => {
    expect(resolverComuna(texto)).toBe(comuna);
  });

  it("sin comuna nombrada devuelve undefined", () => {
    expect(resolverComuna("cerca del Metro Manuel Montt")).toBeUndefined();
    expect(resolverComuna("")).toBeUndefined();
    expect(resolverComuna("Nuñoabla")).toBeUndefined();
  });
});
