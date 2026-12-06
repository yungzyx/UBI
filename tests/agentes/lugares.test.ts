import { describe, expect, it } from "vitest";
import metro from "@data/osm/metro.json";
import { buscarLugar, LUGARES, resolverUbicacion } from "@/lib/agentes/lugares";

describe("gazetteer de Providencia", () => {
  it("cada lugar trae coordenadas en Providencia, alias y fuente con fecha", () => {
    // LUGARES junta todas las comunas; aquí se revisan solo los de Providencia (Ñuñoa: lugares-nunoa.test.ts).
    const providencia = LUGARES.filter((l) => l.comuna === "providencia");
    expect(providencia.length).toBeGreaterThan(20);
    for (const l of providencia) {
      expect(l.lat).toBeGreaterThan(-33.46);
      expect(l.lat).toBeLessThan(-33.40);
      expect(l.lng).toBeGreaterThan(-70.65);
      expect(l.lng).toBeLessThan(-70.57);
      expect(l.alias.length).toBeGreaterThan(0);
      expect(l.fuente.nombre).toMatch(/OpenStreetMap/);
      expect(l.fuente.fecha).toMatch(/^\d{4}-\d{2}-\d{2}/);
    }
  });

  it("las estaciones de Metro salen de data/osm/metro.json", () => {
    const estacion = metro.features.find((f) => f.properties.tipo === "estacion" && f.properties.nombre === "Manuel Montt")!;
    const lugar = LUGARES.find((l) => l.nombre === "Metro Manuel Montt")!;
    expect(lugar.tipo).toBe("metro");
    expect([lugar.lng, lugar.lat]).toEqual(estacion.geometry.coordinates);
  });

  it("ningún alias pertenece a dos lugares", () => {
    const alias = LUGARES.flatMap((l) => l.alias);
    expect(new Set(alias).size).toBe(alias.length);
  });
});

describe("buscarLugar", () => {
  it.each([
    ["Quiero un restaurante cerca del Metro Manuel Montt", "Metro Manuel Montt"],
    ["a pasos de la estación Manuel Montt", "Metro Manuel Montt"],
    ["cerca de la estacion de metro Los Leones", "Metro Los Leones"],
    ["en el barrio Barros Borgoño", "Barrio Barros Borgoño"],
    ["frente al Parque Inés de Suárez", "Parque Inés de Suárez"],
    ["por Plaza Italia", "Plaza Baquedano"],
  ])("«%s» → %s", (texto, nombre) => {
    expect(buscarLugar(texto)?.nombre).toBe(nombre);
  });

  it("prefiere el alias más largo: «Metro Manuel Montt» no es el «Barrio Manuel Montt»", () => {
    expect(buscarLugar("barrio manuel montt")?.nombre).toBe("Barrio Manuel Montt");
    expect(buscarLugar("metro manuel montt")?.nombre).toBe("Metro Manuel Montt");
  });

  it("sin un lugar conocido no devuelve nada", () => {
    expect(buscarLugar("cerca del metro")).toBeUndefined();
    expect(buscarLugar("en la Avenida Manuel Montt")).toBeUndefined();
    expect(buscarLugar("Restaurante de almuerzos barato para estudiantes")).toBeUndefined();
  });
});

describe("resolverUbicacion", () => {
  it("resuelve la referencia a las coordenadas del gazetteer con radio de 800 m", () => {
    const lugar = LUGARES.find((l) => l.nombre === "Metro Manuel Montt")!;
    expect(resolverUbicacion("metro manuel montt")).toEqual({
      referencia: "Metro Manuel Montt",
      lat: lugar.lat,
      lng: lugar.lng,
      radioM: 800,
    });
  });

  it("acepta otro radio", () => {
    expect(resolverUbicacion("Barrio Barros Borgoño", 500)?.radioM).toBe(500);
  });

  it("sin referencia o sin calce no hay ubicación", () => {
    expect(resolverUbicacion(undefined)).toBeUndefined();
    expect(resolverUbicacion(null)).toBeUndefined();
    expect(resolverUbicacion("  ")).toBeUndefined();
    expect(resolverUbicacion("la casa de mi abuela")).toBeUndefined();
  });
});
