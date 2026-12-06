import { describe, expect, it } from "vitest";
import type { Perfil, Zona } from "@/lib/types";
import { crearEvaluadoresExtra, type DatosExtra } from "@/lib/evaluadores/factores-extra";

const fuente = { nombre: "OSM de prueba", fecha: "2026-12-06" };
const perfil = {} as Perfil;

function zona(id: string, lng: number, lat: number): Zona {
  const d = 0.0005;
  return {
    id,
    centroide: [lng, lat],
    geometria: { type: "Polygon", coordinates: [[[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]]] },
  };
}

const zonas = [zona("a", -70.61, -33.43), zona("b", -70.58, -33.43), zona("c", -70.55, -33.43)];
const vacio: DatosExtra = { fuente, estacionamientos: [], parques: [], bicicleteros: [], ciclovias: [], autopistas: [] };

describe("estacionamientos, parques, bicicleta y carga", () => {
  it("sin datos extra (comuna no descargada), los cuatro quedan sin dato con puntaje neutro", () => {
    const ev = crearEvaluadoresExtra(vacio);
    for (const f of ["estacionamientos", "parques", "bicicleta", "carga"] as const) {
      expect(ev[f](perfil, zonas).every((x) => x.sinDato === true && x.puntaje === 50 && x.dimension === f)).toBe(true);
    }
  });

  it("Estacionamientos: más estacionamientos a 400 m, más puntaje", () => {
    const d = { ...vacio, estacionamientos: [[-70.6101, -33.4301], [-70.6099, -33.4299], [-70.5801, -33.43]] as [number, number][] };
    const [a, b, c] = crearEvaluadoresExtra(d).estacionamientos(perfil, zonas);
    expect(a.puntaje).toBeGreaterThan(b.puntaje);
    expect(b.puntaje).toBeGreaterThan(c.puntaje);
    expect(a.evidencia[0]).toMatchObject({ dato: "Estacionamientos a 400 m", valor: 2 });
  });

  it("Llegar en bicicleta: 100 con ciclovía pegada y 0 sin ciclovía a 600 m", () => {
    const d = { ...vacio, ciclovias: [{ coordenadas: [[-70.611, -33.43], [-70.609, -33.43]] as [number, number][] }] };
    const [a, , c] = crearEvaluadoresExtra(d).bicicleta(perfil, zonas);
    expect(a.puntaje).toBe(100);
    expect(c.puntaje).toBe(0);
    expect(c.sinDato).toBeUndefined();
  });

  it("Carga: 100 a ≤ 300 m de una autopista y nombra la vía", () => {
    const d = { ...vacio, autopistas: [{ nombre: "Autopista Prueba", coordenadas: [[-70.611, -33.431], [-70.609, -33.431]] as [number, number][] }] };
    const [a, , c] = crearEvaluadoresExtra(d).carga(perfil, zonas);
    expect(a.puntaje).toBe(100);
    expect(a.evidencia[0].dato).toContain("Autopista Prueba");
    expect(c.puntaje).toBe(0);
  });
});
