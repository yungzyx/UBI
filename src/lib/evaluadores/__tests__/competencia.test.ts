import { destination } from "@turf/turf";
import { describe, expect, it } from "vitest";
import { contarEnRadio, crearEvaluadorCompetencia, puntajePorPercentil } from "../competencia";
import { ZONA_A, ZONA_B, ZONA_C, fuenteFixture, gastronomiaFixture, perfil } from "./fixture-competencia";

const evaluar = crearEvaluadorCompetencia({ fuente: fuenteFixture, gastronomia: gastronomiaFixture });

describe("contarEnRadio", () => {
  const puntos = gastronomiaFixture.features.map((f) => f.geometry.coordinates as [number, number]);
  it("cuenta solo lo que está dentro del radio", () => {
    expect(contarEnRadio(puntos, ZONA_A.centroide, 400)).toBe(4);
    expect(contarEnRadio(puntos, ZONA_A.centroide, 500)).toBe(5);
    expect(contarEnRadio(puntos, ZONA_A.centroide, 75)).toBe(1);
    expect(contarEnRadio(puntos, ZONA_C.centroide, 400)).toBe(0);
  });

  it("no pierde locales en el borde del radio medido con Turf, en cualquier rumbo", () => {
    for (const rumbo of [0, 45, 90, 135, 180, 270]) {
      const dentro = destination(ZONA_A.centroide, 399.9, rumbo, { units: "meters" }).geometry.coordinates as [number, number];
      const fuera = destination(ZONA_A.centroide, 400.1, rumbo, { units: "meters" }).geometry.coordinates as [number, number];
      expect(contarEnRadio([dentro, fuera], ZONA_A.centroide, 400)).toBe(1);
    }
  });
});

describe("puntajePorPercentil", () => {
  it("menos competencia, más puntaje; empates comparten puntaje", () => {
    expect(puntajePorPercentil(0, [0, 5, 10])).toBe(100);
    expect(puntajePorPercentil(5, [0, 5, 10])).toBe(50);
    expect(puntajePorPercentil(10, [0, 5, 10])).toBe(0);
    expect(puntajePorPercentil(3, [3, 3, 3])).toBe(50);
    expect(puntajePorPercentil(1, [1, 1, 9])).toBe(75);
  });
  it("una sola zona es neutra", () => {
    expect(puntajePorPercentil(7, [7])).toBe(50);
  });
});

describe("evaluador de Competencia", () => {
  it("restaurante cuenta todas las etiquetas gastronómicas a 400 m", () => {
    const [a, b, c] = evaluar(perfil("restaurante"), [ZONA_A, ZONA_B, ZONA_C]);
    expect(a).toMatchObject({ zona: "A", dimension: "competencia", puntaje: 0 });
    expect(b.puntaje).toBe(50);
    expect(c.puntaje).toBe(100);
    expect(a.evidencia[0]).toMatchObject({ dato: "Locales gastronómicos a 400 m", valor: 4, unidad: "locales" });
    expect(a.evidencia[0].fuente.detalle).toContain("amenity=restaurant|fast_food|cafe|bar|pub|food_court");
    expect(a.evidencia[1]).toMatchObject({ valor: 1, unidad: "locales" });
    expect(a.fuente).toEqual([fuenteFixture]);
  });

  it("el radio es configurable", () => {
    const amplio = crearEvaluadorCompetencia({ fuente: fuenteFixture, gastronomia: gastronomiaFixture }, { radioMetros: 500 });
    expect(amplio(perfil(), [ZONA_A])[0].evidencia[0]).toMatchObject({ dato: "Locales gastronómicos a 500 m", valor: 5 });
  });

  it("cafetería solo cuenta cafés", () => {
    const [a, b] = evaluar(perfil("cafeteria"), [ZONA_A, ZONA_B]);
    expect(a.evidencia[0].valor).toBe(1);
    expect(b.evidencia[0].valor).toBe(0);
    expect(b.puntaje).toBeGreaterThan(a.puntaje);
  });

  it("giro sin etiquetas OSM da puntaje neutro con la razón", () => {
    const [a] = evaluar(perfil("ferreteria"), [ZONA_A]);
    expect(a.puntaje).toBe(50);
    expect(a.evidencia[0].valor).toBe("sin dato");
  });

  it("es determinista", () => {
    expect(evaluar(perfil(), [ZONA_A, ZONA_B, ZONA_C])).toEqual(evaluar(perfil(), [ZONA_A, ZONA_B, ZONA_C]));
  });
});
