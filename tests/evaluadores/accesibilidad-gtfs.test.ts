import { describe, expect, it } from "vitest";
import {
  busesCercanos,
  estacionMasCercana,
  evaluarAccesoBusesGtfs,
  evaluarAccesoMetroGtfs,
  evaluarAccesibilidadZona,
  transporte,
} from "@/lib/evaluadores/accesibilidad-gtfs";
import { zonasProvidencia } from "@/lib/normativa/grilla";
import { cajaComunas } from "../helpers/caja";
import { horariosEnParada, partir, segundos } from "../../scripts/datos/transporte-providencia";

describe("datos del GTFS", () => {
  it("trae las estaciones de metro de Providencia con sus líneas", () => {
    const metro = Object.fromEntries(transporte.paradas.filter((p) => p.modo === "metro").map((p) => [p.nombre, p.servicios]));
    expect(metro["Los Leones"]).toEqual(["L1", "L6"]);
    expect(metro["Pedro de Valdivia"]).toEqual(["L1"]);
    expect(metro["Manuel Montt"]).toEqual(["L1"]);
    expect(metro["Inés de Suárez"]).toEqual(["L6"]);
    expect(transporte.fuente.nombre).toContain("DTPM");
  });

  it("cada parada tiene servicios y coordenadas cerca de las comunas cargadas (+ ~3 km)", () => {
    const [oeste, sur, este, norte] = cajaComunas(0.03);
    for (const p of transporte.paradas) {
      expect(p.servicios.length, p.id).toBeGreaterThan(0);
      expect(p.coordenadas[0]).toBeGreaterThan(oeste);
      expect(p.coordenadas[0]).toBeLessThan(este);
      expect(p.coordenadas[1]).toBeGreaterThan(sur);
      expect(p.coordenadas[1]).toBeLessThan(norte);
    }
  });

  it("frecuencias: metro L1 en punta pasa cada 1-3 min por sentido y Los Leones (L1+L6) supera a Pedro de Valdivia (L1)", () => {
    const m = Object.fromEntries(transporte.paradas.filter((p) => p.modo === "metro").map((p) => [p.nombre, p]));
    const porSentido = m["Pedro de Valdivia"].salidasPorHoraPunta / 2;
    expect(porSentido).toBeGreaterThanOrEqual(20);
    expect(porSentido).toBeLessThanOrEqual(60);
    expect(m["Los Leones"].salidasPorHoraPunta).toBeGreaterThan(m["Pedro de Valdivia"].salidasPorHoraPunta);
    for (const p of transporte.paradas) expect(p.salidasPorHoraPunta * 2).toBeLessThanOrEqual(p.salidasDiaHabil);
  });

  it("horarios de viajes por frecuencia: cada headway dentro de la ventana, más el desfase de la parada", () => {
    expect(segundos("25:10:05")).toBe(25 * 3600 + 10 * 60 + 5);
    expect(horariosEnParada(60, 999)).toEqual([999]);
    const v = [{ inicio: segundos("07:00:00"), fin: segundos("07:30:00"), headway: 600 }];
    expect(horariosEnParada(120, 0, v)).toEqual([25320, 25920, 26520]);
  });

  it("el lector CSV respeta comillas", () => {
    expect(partir('a,"b, c",d')).toEqual(["a", "b, c", "d"]);
  });
});

describe("evaluarAccesoMetroGtfs y evaluarAccesoBusesGtfs", () => {
  it.each([
    ["acceso_metro", evaluarAccesoMetroGtfs],
    ["acceso_buses", evaluarAccesoBusesGtfs],
  ] as const)("%s cumple el contrato y discrimina entre zonas", (factor, evaluar) => {
    const r = evaluar({} as never, zonasProvidencia);
    expect(r.map((x) => x.zona)).toEqual(zonasProvidencia.map((z) => z.id));
    for (const x of r) {
      expect(x.dimension).toBe(factor);
      expect(x.puntaje).toBeGreaterThanOrEqual(0);
      expect(x.puntaje).toBeLessThanOrEqual(100);
      for (const e of x.evidencia) expect(e.fuente.nombre).toContain("DTPM");
    }
    expect(new Set(r.map((x) => x.puntaje)).size).toBeGreaterThan(20);
  });

  it("no depende del giro ni del público", () => {
    const zonas = zonasProvidencia.slice(0, 20);
    for (const evaluar of [evaluarAccesoMetroGtfs, evaluarAccesoBusesGtfs]) {
      const a = evaluar({ giro: "bar", publicoObjetivo: ["estudiantes"] } as never, zonas);
      const b = evaluar({ giro: "farmacia", publicoObjetivo: [] } as never, zonas);
      expect(a).toEqual(b);
    }
  });

  it("una zona junto a metro Los Leones supera a la mediana", () => {
    const cerca = zonasProvidencia
      .map((z) => ({ z, e: estacionMasCercana(z.centroide) }))
      .filter((x) => x.e.estacion.nombre === "Los Leones")
      .sort((a, b) => a.e.distanciaM - b.e.distanciaM);
    const z = cerca[0].z;
    expect(cerca[0].e.distanciaM).toBeLessThan(300);
    expect(evaluarAccesibilidadZona(z, "acceso_metro").puntaje).toBeGreaterThan(50);
  });

  it("la estación más cercana y los buses son coherentes con la evidencia", () => {
    const z = zonasProvidencia[10];
    const r = evaluarAccesibilidadZona(z, "acceso_metro");
    expect(String(r.evidencia[0].valor)).toContain(estacionMasCercana(z.centroide).estacion.nombre);
    expect(r.evidencia.some((e) => /bus|Paradero/.test(e.dato))).toBe(false);
    const rb = evaluarAccesibilidadZona(z, "acceso_buses");
    expect(rb.evidencia.some((e) => /Estación|Trenes/.test(e.dato))).toBe(false);
    const b = busesCercanos(z);
    expect(rb.evidencia.find((e) => e.dato.startsWith("Servicios de bus distintos"))?.valor).toBe(b.servicios.length);
    if (b.mejor) for (const p of b.paraderos) expect(p.salidasPorHoraPunta).toBeLessThanOrEqual(b.mejor.salidasPorHoraPunta);
  });
});
