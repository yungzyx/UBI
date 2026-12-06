import { describe, expect, it } from "vitest";
import { aplicarPreferencia } from "@/lib/motor/preferencia";
import type { FactorId, ZonaDescartada, ZonaRankeada } from "@/lib/types";

// Ids con el CUT de la comuna: 13123 = Providencia, 13120 = Ñuñoa.
const PROV = (n: number) => `mz-13123${String(n).padStart(9, "0")}`;
const NUNOA = (n: number) => `mz-13120${String(n).padStart(9, "0")}`;

const vector = (v: Partial<Record<FactorId, number>>) =>
  ({ demanda: 0, atractores: 0, competencia: 0, costo: 0, acceso_metro: 0, acceso_buses: 0, acceso_vehicular: 0, ...v }) as Record<FactorId, number>;

function zona(id: string, puntajeFinal: number, permitido: true | "ambiguo" = true, v: Partial<Record<FactorId, number>> = {}): ZonaRankeada {
  return {
    zona: id,
    puntajeFinal,
    puntajes: vector(v),
    normativa: { zona: id, dimension: "normativa", puntaje: 100, permitido, razon: "", evidencia: [], fuente: [] } as ZonaRankeada["normativa"],
    resultados: [],
  };
}

function descartada(id: string, puntajeSinFiltro: number): ZonaDescartada {
  return {
    zona: id,
    puntajeSinFiltro,
    posicionSinFiltro: 99,
    puntajes: vector({}),
    normativa: { zona: id, dimension: "normativa", puntaje: 0, permitido: false, razon: "", evidencia: [], fuente: [] } as ZonaDescartada["normativa"],
  };
}

function ranking(todas: ZonaRankeada[], descartadas: ZonaDescartada[] = []) {
  const ordenadas = [...todas].sort((a, b) => b.puntajeFinal - a.puntajeFinal);
  return { todas: ordenadas, top: ordenadas.filter((z) => z.normativa.permitido === true).slice(0, 3), descartadas };
}

const pesos = vector({ demanda: 0.5, costo: 0.5 });

describe("aplicarPreferencia", () => {
  const base = ranking(
    [
      zona(NUNOA(1), 81, true, { demanda: 70, costo: 92 }),
      zona(PROV(1), 72, true, { demanda: 74, costo: 70 }),
      zona(PROV(2), 60),
      zona(NUNOA(2), 55),
      zona(PROV(3), 50, "ambiguo"),
      zona(PROV(4), 40),
    ],
    [descartada(PROV(9), 65), descartada(NUNOA(9), 90)],
  );

  it("sin preferencia el top es el global y se muestra la comuna de la #1", () => {
    const r = aplicarPreferencia(base, undefined, pesos);
    expect(r.ranking.top.map((z) => z.zona)).toEqual([NUNOA(1), PROV(1), PROV(2)]);
    expect(r.comparacion).toBeUndefined();
    expect(r.comunasVisibles).toEqual(["nunoa"]);
  });

  it("con preferencia el top sale solo de esa comuna y las descartadas se re-posicionan dentro de ella", () => {
    const r = aplicarPreferencia(base, "providencia", pesos);
    expect(r.ranking.top.map((z) => z.zona)).toEqual([PROV(1), PROV(2), PROV(4)]);
    expect(r.ranking.todas.every((z) => z.zona.startsWith("mz-13123"))).toBe(true);
    expect(r.ranking.descartadas.map((d) => d.zona)).toEqual([PROV(9)]);
    // 65 solo lo supera la 72 entre las permitidas de Providencia → habría quedado #2
    expect(r.ranking.descartadas[0].posicionSinFiltro).toBe(2);
    expect(r.comunasVisibles).toEqual(["providencia", "nunoa"]);
  });

  it("arma la comparación con la diferencia motor − preferencia en los factores con peso", () => {
    const r = aplicarPreferencia(base, "providencia", pesos);
    expect(r.comparacion?.motor).toMatchObject({ comuna: "nunoa", mejor: { zona: NUNOA(1) } });
    expect(r.comparacion?.preferencia.mejor?.zona).toBe(PROV(1));
    expect(r.comparacion?.diferencia).toEqual({ puntajeFinal: 9, porFactor: { demanda: -4, costo: 22 } });
    expect(r.comparacion?.frase).toContain("Ñuñoa");
    expect(r.comparacion?.frase).toContain("9");
    expect(r.comparacion?.frase).toContain("precio del suelo (+22)");
  });

  it("no hay comparación si la mejor global ya está dentro de la preferencia", () => {
    const r = aplicarPreferencia(base, "nunoa", pesos);
    expect(r.comparacion).toBeUndefined();
    expect(r.comunasVisibles).toEqual(["nunoa"]);
  });

  it("si la preferencia no tiene zonas permitidas, el top queda vacío pero la comparación muestra la mejor del motor", () => {
    const soloAmbigua = ranking([zona(NUNOA(1), 81), zona(PROV(3), 50, "ambiguo")]);
    const r = aplicarPreferencia(soloAmbigua, "providencia", pesos);
    expect(r.ranking.top).toEqual([]);
    expect(r.comparacion?.preferencia.mejor).toBeUndefined();
    expect(r.comparacion?.motor.mejor.zona).toBe(NUNOA(1));
    expect(r.comparacion?.diferencia.puntajeFinal).toBe(81);
  });
});
