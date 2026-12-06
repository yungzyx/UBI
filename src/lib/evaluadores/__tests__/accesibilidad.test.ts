import { destination, distance } from "@turf/turf";
import { describe, expect, it } from "vitest";
import { crearEvaluadorAccesibilidad, crearMedidor, puntajeAccesibilidad } from "../accesibilidad";
import { ZONA_A, ZONA_B, ZONA_C, datosFixture, fuenteFixture, perfil } from "./fixture-accesibilidad";

const medir = crearMedidor(datosFixture);
const evaluar = crearEvaluadorAccesibilidad(datosFixture);

describe("crearMedidor", () => {
  it("mide Metro, paraderos y vía principal desde el centroide", () => {
    const a = medir(ZONA_A.centroide);
    expect(a.distanciaMetroM).toBeCloseTo(200, 0);
    expect(a.estacionMetro).toBe("Centro");
    expect(a.paraderos).toBe(7);
    expect(a.distanciaViaM).toBeCloseTo(100, 0);
    expect(a.nombreVia).toBe("Av. Fixture");

    const b = medir(ZONA_B.centroide);
    expect(b.distanciaMetroM).toBeCloseTo(950, -1);
    expect(b.paraderos).toBe(3);
    expect(b.distanciaViaM).toBeNull();
  });
});

describe("bordes de los radios con la métrica de Turf", () => {
  it("cuenta paraderos y vías justo dentro del radio en cualquier rumbo", () => {
    for (const rumbo of [0, 45, 90, 180, 270]) {
      const paradero = destination(ZONA_C.centroide, 299.9, rumbo, { units: "meters" }).geometry.coordinates as [number, number];
      const viaPunto = destination(ZONA_C.centroide, 149.9, rumbo, { units: "meters" }).geometry.coordinates as [number, number];
      expect(distance(ZONA_C.centroide, paradero, { units: "meters" })).toBeLessThan(300);
      const medidor = crearMedidor({
        ...datosFixture,
        paraderos: { type: "FeatureCollection", features: [{ type: "Feature", properties: { osm: "node/99" }, geometry: { type: "Point", coordinates: paradero } }] },
        viasPrincipales: {
          type: "FeatureCollection",
          features: [{ type: "Feature", properties: { osm: "way/99", highway: "primary" }, geometry: { type: "LineString", coordinates: [viaPunto, viaPunto] } }],
        },
      });
      const m = medidor(ZONA_C.centroide);
      expect(m.paraderos).toBe(1);
      expect(m.distanciaViaM).not.toBeNull();
    }
  });
});

describe("puntajeAccesibilidad", () => {
  it("aplica la fórmula documentada", () => {
    expect(puntajeAccesibilidad({ distanciaMetroM: 200, paraderos: 7, distanciaViaM: 100 })).toEqual({ metro: 100, paraderos: 100, via: 100, puntaje: 100 });
    expect(puntajeAccesibilidad({ distanciaMetroM: 750, paraderos: 3, distanciaViaM: null })).toEqual({ metro: 50, paraderos: 50, via: 0, puntaje: 40 });
    expect(puntajeAccesibilidad({ distanciaMetroM: 1500, paraderos: 0, distanciaViaM: null }).puntaje).toBe(0);
    expect(puntajeAccesibilidad({ distanciaMetroM: Infinity, paraderos: 0, distanciaViaM: 10 }).puntaje).toBe(20);
  });
});

describe("evaluador de Accesibilidad", () => {
  it("puntúa y deja la evidencia con unidad y Fuente", () => {
    const [a, b, c] = evaluar(perfil, [ZONA_A, ZONA_B, ZONA_C]);
    expect(a).toMatchObject({ zona: "A", dimension: "accesibilidad", puntaje: 100 });
    expect(a.evidencia).toEqual([
      expect.objectContaining({ dato: "Distancia al acceso de Metro más cercano (estación Centro)", valor: 200, unidad: "m" }),
      expect.objectContaining({ dato: "Paraderos de bus a 300 m", valor: 7, unidad: "paraderos" }),
      expect.objectContaining({ dato: "Distancia a la vía principal más cercana (Av. Fixture)", valor: 100, unidad: "m" }),
    ]);
    expect(b.puntaje).toBe(Math.round(0.5 * ((1200 - 950) / 900) * 100 + 0.3 * 50));
    expect(b.evidencia[2]).toMatchObject({ dato: "Vía principal a 150 m", valor: "no hay" });
    expect(c.puntaje).toBe(0);
    for (const r of [a, b, c]) {
      expect(r.fuente).toEqual([fuenteFixture]);
      for (const e of r.evidencia) expect(e.fuente.nombre).toBe(fuenteFixture.nombre);
    }
  });

  it("sin Metro en los datos la evidencia lo dice", () => {
    const sinMetro = crearEvaluadorAccesibilidad({ ...datosFixture, metro: { type: "FeatureCollection", features: [] } });
    const [a] = sinMetro(perfil, [ZONA_A]);
    expect(a.evidencia[0]).toMatchObject({ valor: "sin dato" });
    expect(a.puntaje).toBe(50);
  });

  it("es determinista", () => {
    expect(evaluar(perfil, [ZONA_A, ZONA_B])).toEqual(evaluar(perfil, [ZONA_A, ZONA_B]));
  });
});
