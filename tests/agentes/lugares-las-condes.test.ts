import * as turf from "@turf/turf";
import type { FeatureCollection, MultiPolygon } from "geojson";
import { describe, expect, it } from "vitest";
import limite from "@data/osm/limite.json";
import { buscarLugar, LUGARES, resolverComuna, resolverUbicacion } from "@/lib/agentes/lugares";

const limites = limite as FeatureCollection<MultiPolygon, { nombre: string; comuna: string }>;
const contorno = (comuna: string) => limites.features.find((f) => f.properties.comuna === comuna)!;
const dentroDe = (comuna: string, lat: number, lng: number) => turf.booleanPointInPolygon(turf.point([lng, lat]), contorno(comuna));

describe("gazetteer de Las Condes", () => {
  it.each([
    ["Quiero un café cerca del Metro Escuela Militar", "Metro Escuela Militar"],
    ["cerca del metro Manquehue", "Metro Manquehue"],
    ["a pasos del metro Hernando de Magallanes", "Metro Hernando de Magallanes"],
    ["cerca de la estacion de metro Los Dominicos", "Metro Los Dominicos"],
    ["cerca de Parque Arauco", "Parque Arauco"],
    ["en el Mall Parque Arauco", "Parque Arauco"],
    ["dentro del Alto Las Condes", "Cenco Alto Las Condes"],
    ["cerca de Apumanque", "Centro Comercial Apumanque"],
    ["por el barrio Sanhattan", "Sanhattan"],
  ])("«%s» → %s, dentro de Las Condes", (texto, nombre) => {
    const lugar = buscarLugar(texto);
    expect(lugar?.nombre).toBe(nombre);
    expect(lugar?.comuna).toBe("las-condes");
    expect(dentroDe("las-condes", lugar!.lat, lugar!.lng)).toBe(true);
  });

  it("resolverUbicacion da coordenadas en Las Condes", () => {
    for (const texto of ["cerca del metro Manquehue", "cerca de Parque Arauco"]) {
      const u = resolverUbicacion(texto)!;
      expect(u.radioM).toBe(800);
      expect(dentroDe("las-condes", u.lat, u.lng)).toBe(true);
      expect(dentroDe("providencia", u.lat, u.lng)).toBe(false);
    }
  });

  it("cada lugar de Las Condes trae fuente OSM con fecha", () => {
    const propios = LUGARES.filter((l) => l.comuna === "las-condes");
    expect(propios.length).toBeGreaterThan(20);
    expect(propios.some((l) => l.tipo === "metro")).toBe(true);
    expect(propios.some((l) => l.tipo === "barrio")).toBe(true);
    for (const l of propios) {
      expect(l.fuente.nombre).toMatch(/OpenStreetMap/);
      expect(l.fuente.fecha).toMatch(/^\d{4}-\d{2}-\d{2}/);
    }
  });

  it("Metro El Golf (dentro del límite de Las Condes) se asigna a Las Condes, no a Providencia", () => {
    expect(buscarLugar("cerca del metro El Golf")?.comuna).toBe("las-condes");
  });
});

describe("resolverComuna con Las Condes", () => {
  it.each([
    ["Quiero abrir un café en Las Condes", "las-condes"],
    ["en LAS CONDES", "las-condes"],
    ["entre Providencia y Las Condes", "providencia"],
    ["entre Las Condes y Ñuñoa", "las-condes"],
  ])("«%s» → %s", (texto, comuna) => {
    expect(resolverComuna(texto)).toBe(comuna);
  });

  it("no confunde «las condes» con otras palabras", () => {
    expect(resolverComuna("las condesas")).toBeUndefined();
  });
});
