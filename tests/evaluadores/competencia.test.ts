import { destination } from "@turf/turf";
import { describe, expect, it } from "vitest";
import { crearEvaluadorAtractores } from "@/lib/evaluadores/atractores";
import { contarEnRadio, crearEvaluadorCompetencia, puntajePorPercentil } from "@/lib/evaluadores/competencia";
import { ZONA_A, ZONA_B, ZONA_C, fuenteFixture, negociosFixture, perfil } from "./fixture-competencia";

const datos = { fuente: fuenteFixture, negocios: negociosFixture };
const evaluar = crearEvaluadorCompetencia(datos);
const GASTRONOMIA = ["amenity=restaurant", "amenity=fast_food", "amenity=cafe", "amenity=bar", "amenity=pub", "amenity=food_court"];
const restaurante = (radioM = 400) => perfil({ etiquetas: GASTRONOMIA, radioM, sentido: "evitar" });

describe("contarEnRadio", () => {
  const puntos = negociosFixture.features.map((f) => f.geometry.coordinates as [number, number]);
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
  it("cuenta las etiquetas elegidas a su radio; con sentido evitar, menos es mejor", () => {
    const [a, b, c] = evaluar(restaurante(), [ZONA_A, ZONA_B, ZONA_C]);
    expect(a).toMatchObject({ zona: "A", dimension: "competencia", puntaje: 0 });
    expect(b.puntaje).toBe(50);
    expect(c.puntaje).toBe(100);
    expect(a.evidencia[0]).toMatchObject({ dato: "Competidores a 400 m", valor: 4, unidad: "locales" });
    expect(a.evidencia[0].fuente.detalle).toContain("amenity=restaurant | amenity=fast_food");
    expect(a.evidencia[1]).toMatchObject({ valor: 1, unidad: "locales" });
    expect(a.fuente).toEqual([fuenteFixture]);
  });

  it("usa el radio que eligió el análisis", () => {
    expect(evaluar(restaurante(500), [ZONA_A])[0].evidencia[0]).toMatchObject({ dato: "Competidores a 500 m", valor: 5 });
  });

  it("solo cuenta las etiquetas pedidas", () => {
    const [a, b] = evaluar(perfil({ etiquetas: ["amenity=cafe"], radioM: 400, sentido: "evitar" }), [ZONA_A, ZONA_B]);
    expect(a.evidencia[0].valor).toBe(1);
    expect(b.evidencia[0].valor).toBe(0);
    expect(b.puntaje).toBeGreaterThan(a.puntaje);
  });

  it("con sentido agrupar, tener más del rubro cerca suma", () => {
    const [a, b, c] = evaluar(perfil({ etiquetas: GASTRONOMIA, radioM: 400, sentido: "agrupar" }), [ZONA_A, ZONA_B, ZONA_C]);
    expect([a.puntaje, b.puntaje, c.puntaje]).toEqual([100, 50, 0]);
  });

  it("sin parámetros da puntaje neutro con la razón", () => {
    const [a] = evaluar(perfil(), [ZONA_A]);
    expect(a.puntaje).toBe(50);
    expect(a.evidencia[0].valor).toBe("sin dato");
  });

  it("es determinista", () => {
    expect(evaluar(restaurante(), [ZONA_A, ZONA_B, ZONA_C])).toEqual(evaluar(restaurante(), [ZONA_A, ZONA_B, ZONA_C]));
  });
});

describe("evaluador de Atractores", () => {
  const atractores = crearEvaluadorAtractores(datos);

  it("más atractores cerca, más puntaje", () => {
    const [a, b, c] = atractores(perfil(undefined, { etiquetas: ["amenity=restaurant"], radioM: 400 }), [ZONA_A, ZONA_B, ZONA_C]);
    expect(a).toMatchObject({ dimension: "atractores", puntaje: 100 });
    expect(a.evidencia[0]).toMatchObject({ dato: "Atractores a 400 m", valor: 3 });
    expect([b.puntaje, c.puntaje]).toEqual([25, 25]);
  });

  it("sin parámetros da puntaje neutro", () => {
    expect(atractores(perfil(), [ZONA_A, ZONA_B]).map((r) => r.puntaje)).toEqual([50, 50]);
  });
});
