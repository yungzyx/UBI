import { describe, expect, it } from "vitest";
import type {
  Dimension,
  DimensionPonderada,
  Perfil,
  ResultadoEvaluador,
  ResultadoNormativa,
  Zona,
} from "@/lib/types";
import {
  calcularRanking,
  crearEvaluadorNormativaMock,
  elegirFinalistas,
  evaluarConMocks,
  FUENTE_MOCK,
  normalizarPesos,
  RAZON_SIN_NORMATIVA,
  reescalarPorPercentil,
  sumaPonderada,
} from "@/lib/motor";
import { FACTORES } from "@/lib/factores";
import { zonasMock } from "@/lib/mock";
import { factoresDePrueba, pesosCon } from "../helpers/perfil";

const PESOS_DEMO: Perfil["pesos"] = pesosCon({ demanda: 0.35, competencia: 0.25, costo: 0.2, acceso_metro: 0.2 });

function perfil(parciales: Partial<Perfil["pesos"]> = PESOS_DEMO): Perfil {
  const pesos = pesosCon(parciales);
  return {
    giro: "cafeteria",
    descripcionGiro: "Cafetería de especialidad",
    publicoObjetivo: ["familias_jovenes"],
    pesos,
    factores: factoresDePrueba("cafeteria"),
    textoOriginal: "Quiero abrir una cafetería",
  };
}

function zona(id: string, zonaPRC?: string): Zona {
  return {
    id,
    geometria: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
    centroide: [0.5, 0.5],
    ...(zonaPRC ? { zonaPRC } : {}),
  };
}

function resultado(zonaId: string, dimension: Dimension, puntaje: number): ResultadoEvaluador {
  return { zona: zonaId, dimension, puntaje, evidencia: [], fuente: [FUENTE_MOCK] };
}

function normativa(zonaId: string, permitido: ResultadoNormativa["permitido"]): ResultadoNormativa {
  return {
    ...resultado(zonaId, "normativa", permitido === true ? 100 : 0),
    dimension: "normativa",
    permitido,
    razon: `permitido=${String(permitido)}`,
  };
}

function evaluada(
  zonaId: string,
  puntajes: Partial<Record<DimensionPonderada, number>>,
  permitido: ResultadoNormativa["permitido"] = true,
): ResultadoEvaluador[] {
  return [
    normativa(zonaId, permitido),
    ...Object.entries(puntajes).map(([d, p]) => resultado(zonaId, d as DimensionPonderada, p)),
  ];
}

const COMPLETOS = { demanda: 85, competencia: 80, costo: 72, acceso_metro: 88 };

describe("calcularRanking: filtro duro normativo", () => {
  it("descarta la zona con permitido:false aunque tenga el mejor puntaje y guarda puntajeSinFiltro", () => {
    const r = calcularRanking(perfil(), [zona("a"), zona("b")], [
      ...evaluada("a", { demanda: 100, competencia: 100, costo: 100, acceso_metro: 100 }, false),
      ...evaluada("b", COMPLETOS),
    ]);
    expect(r.todas.map((z) => z.zona)).toEqual(["b"]);
    expect(r.top.map((z) => z.zona)).toEqual(["b"]);
    expect(r.descartadas).toHaveLength(1);
    expect(r.descartadas[0].zona).toBe("a");
    expect(r.descartadas[0].puntajeSinFiltro).toBe(100);
    expect(r.descartadas[0].normativa.permitido).toBe(false);
    expect(r.descartadas[0].normativa.razon).toBe("permitido=false");
  });

  it("ordena las descartadas por puntajeSinFiltro desc para destacar la del momento «whoa»", () => {
    const r = calcularRanking(perfil(), [zona("x"), zona("y"), zona("z")], [
      ...evaluada("x", { demanda: 40, competencia: 40, costo: 40, acceso_metro: 40 }, false),
      ...evaluada("y", { demanda: 90, competencia: 90, costo: 90, acceso_metro: 90 }, false),
      ...evaluada("z", { demanda: 40, competencia: 40, costo: 40, acceso_metro: 40 }, false),
    ]);
    expect(r.todas).toEqual([]);
    expect(r.top).toEqual([]);
    // percentiles entre las 3: y es la más alta (100); x y z empatan abajo y comparten 25
    expect(r.descartadas.map((d) => [d.zona, d.puntajeSinFiltro])).toEqual([
      ["y", 100],
      ["x", 25],
      ["z", 25],
    ]);
  });
});

describe("calcularRanking: normativa ambigua", () => {
  it("mantiene la zona ambigua en el ranking, sin penalizar, marcada para derivar a la DOM", () => {
    const r = calcularRanking(perfil(), [zona("a"), zona("b")], [
      ...evaluada("a", COMPLETOS, "ambiguo"),
      ...evaluada("b", { demanda: 50, competencia: 50, costo: 50, acceso_metro: 50 }),
    ]);
    expect(r.descartadas).toEqual([]);
    expect(r.todas.map((z) => z.zona)).toEqual(["a", "b"]);
    expect(r.todas[0].normativa.permitido).toBe("ambiguo");
    expect(r.todas[0].puntajeFinal).toBe(100);
  });

  it("una zona ambigua no entra al top aunque tenga el mejor puntaje; el top no se rellena con ambiguas", () => {
    const r = calcularRanking(perfil(), [zona("a"), zona("b"), zona("c"), zona("d")], [
      ...evaluada("a", COMPLETOS, "ambiguo"),
      ...evaluada("b", { demanda: 50, competencia: 50, costo: 50, acceso_metro: 50 }),
      ...evaluada("c", { demanda: 40, competencia: 40, costo: 40, acceso_metro: 40 }, "ambiguo"),
      ...evaluada("d", { demanda: 30, competencia: 30, costo: 30, acceso_metro: 30 }),
    ]);
    expect(r.todas.map((z) => z.zona)).toEqual(["a", "b", "c", "d"]);
    expect(r.top.map((z) => z.zona)).toEqual(["b", "d"]);
    expect(r.top.every((z) => z.normativa.permitido === true)).toBe(true);
  });

  it("sin resultado normativo para una zona, la trata como ambigua (nunca la da por permitida)", () => {
    const r = calcularRanking(perfil(), [zona("a")], [
      resultado("a", "demanda", 70),
      { ...resultado("a", "normativa", 100) },
    ]);
    expect(r.todas).toHaveLength(1);
    expect(r.todas[0].normativa).toMatchObject({
      zona: "a",
      dimension: "normativa",
      permitido: "ambiguo",
      razon: RAZON_SIN_NORMATIVA,
    });
    expect(r.todas[0].resultados.map((x) => x.puntaje)).toEqual([70]);
  });
});

describe("calcularRanking: ponderación", () => {
  it("calcula la suma ponderada 0-100 redondeada a 1 decimal", () => {
    // 85*0.35 + 80*0.25 + 72*0.2 + 88*0.2 = 81.75
    expect(sumaPonderada(COMPLETOS, normalizarPesos(PESOS_DEMO))).toBe(81.8);
  });

  it("un factor con peso 0 no aplica: no entra a `resultados` y su puntaje es 0", () => {
    const r = calcularRanking(perfil({ demanda: 1 }), [zona("a"), zona("b")], [
      ...evaluada("a", { demanda: 90, costo: 10 }),
      ...evaluada("b", { demanda: 10, costo: 90 }),
    ]);
    expect(r.todas.map((z) => [z.zona, z.puntajeFinal, z.puntajes.costo])).toEqual([
      ["a", 100, 0],
      ["b", 0, 0],
    ]);
    expect(r.todas[0].resultados.map((x) => x.dimension)).toEqual(["demanda"]);
  });

  it("pondera percentiles: `puntajes` es la posición entre las zonas y `resultados` guarda el puntaje crudo", () => {
    const r = calcularRanking(perfil(), [zona("a"), zona("b")], [
      ...evaluada("a", COMPLETOS),
      ...evaluada("b", { demanda: 10, competencia: 90, costo: 10, acceso_metro: 10 }),
    ]);
    expect(r.todas.map((z) => [z.zona, z.puntajes])).toEqual([
      ["a", pesosCon({ demanda: 100, competencia: 0, costo: 100, acceso_metro: 100 })],
      ["b", pesosCon({ demanda: 0, competencia: 100, costo: 0, acceso_metro: 0 })],
    ]);
    // a: 100*(0.35 + 0.2 + 0.2) = 75; b: 100*0.25 = 25
    expect(r.todas.map((z) => z.puntajeFinal)).toEqual([75, 25]);
    expect(r.todas[0].resultados.map((x) => x.puntaje)).toEqual([85, 80, 72, 88]);
    expect(r.todas[0].resultados.map((x) => x.dimension)).toEqual([
      "demanda",
      "competencia",
      "costo",
      "acceso_metro",
    ]);
  });

  it("los pesos cambian el orden del ranking", () => {
    const zonas = [zona("demanda-alta"), zona("barata")];
    const resultados = [
      ...evaluada("demanda-alta", { demanda: 95, competencia: 50, costo: 20, acceso_metro: 50 }),
      ...evaluada("barata", { demanda: 40, competencia: 50, costo: 95, acceso_metro: 50 }),
    ];
    const porDemanda = calcularRanking(perfil({ demanda: 0.7, competencia: 0.1, costo: 0.1, acceso_metro: 0.1 }), zonas, resultados);
    const porCosto = calcularRanking(perfil({ demanda: 0.1, competencia: 0.1, costo: 0.7, acceso_metro: 0.1 }), zonas, resultados);
    expect(porDemanda.top[0].zona).toBe("demanda-alta");
    expect(porCosto.top[0].zona).toBe("barata");
  });

  it("acota a 0-100 los puntajes fuera de rango antes de reescalar", () => {
    const r = calcularRanking(perfil(), [zona("a"), zona("b")], [
      ...evaluada("a", { demanda: 150, competencia: -20 }),
      ...evaluada("b", { demanda: 100, competencia: 0 }),
    ]);
    const [a, b] = ["a", "b"].map((id) => r.todas.find((z) => z.zona === id)!);
    expect(a.puntajes).toEqual(b.puntajes);
    expect(a.puntajeFinal).toBe(b.puntajeFinal);
  });

  it("un departamento comprimido pesa lo que dice su peso", () => {
    // Demanda casi igual en todas (25-27) y Competencia muy dispersa (0-100), con el mismo peso:
    // sin reescalar, Competencia decidiría sola; con percentiles, la zona mejor en Demanda empata.
    const pesos = { demanda: 0.5, competencia: 0.5, costo: 0, acceso_metro: 0 };
    const r = calcularRanking(perfil(pesos), [zona("dem"), zona("med"), zona("com")], [
      ...evaluada("dem", { demanda: 27, competencia: 0 }),
      ...evaluada("med", { demanda: 26, competencia: 50 }),
      ...evaluada("com", { demanda: 25, competencia: 100 }),
    ]);
    expect(r.todas.map((z) => [z.zona, z.puntajeFinal])).toEqual([
      ["com", 50],
      ["dem", 50],
      ["med", 50],
    ]);
  });
});

describe("calcularRanking: normalización de pesos", () => {
  it("normaliza pesos que no suman 1", () => {
    expect(normalizarPesos({ demanda: 2, competencia: 1, costo: 1, acceso_metro: 0 })).toEqual(
      pesosCon({ demanda: 0.5, competencia: 0.25, costo: 0.25 }),
    );
    const zonas = [zona("a"), zona("b")];
    const resultados = [...evaluada("a", COMPLETOS), ...evaluada("b", { demanda: 10, competencia: 90, costo: 10, acceso_metro: 10 })];
    const escalados = calcularRanking(perfil({ demanda: 35, competencia: 25, costo: 20, acceso_metro: 20 }), zonas, resultados);
    expect(escalados).toEqual(calcularRanking(perfil(), zonas, resultados));
  });

  it("trata pesos negativos o no finitos como 0", () => {
    expect(normalizarPesos({ demanda: 1, competencia: -3, costo: Number.NaN, acceso_metro: Infinity })).toEqual(
      pesosCon({ demanda: 1 }),
    );
  });

  it("si ningún peso es positivo, reparte en partes iguales", () => {
    expect(Object.values(normalizarPesos({ demanda: 0, competencia: 0, costo: 0, acceso_metro: 0 }))).toEqual(
      Array(FACTORES.length).fill(1 / FACTORES.length),
    );
    const r = calcularRanking(perfil({ demanda: 0, competencia: 0, costo: 0, acceso_metro: 0 }), [zona("a")], evaluada("a", { demanda: 80, competencia: 60, costo: 40, acceso_metro: 20 }));
    expect(r.todas[0].puntajeFinal).toBe(50);
  });
});

describe("calcularRanking: dimensión faltante", () => {
  it("renormaliza los pesos sobre las dimensiones presentes de la zona y deja 0 en puntajes", () => {
    // (85*0.35 + 80*0.25 + 72*0.2) / 0.8 = 80.1875
    expect(sumaPonderada({ demanda: 85, competencia: 80, costo: 72 }, normalizarPesos(PESOS_DEMO))).toBe(80.2);
    const r = calcularRanking(perfil(), [zona("a")], evaluada("a", { demanda: 85, competencia: 80, costo: 72 }));
    expect(r.todas[0].puntajes.acceso_metro).toBe(0);
    expect(r.todas[0].resultados.map((x) => x.dimension)).not.toContain("acceso_metro");
  });

  it("cortar una dimensión para todas las zonas equivale a darle peso 0", () => {
    const zonas = [zona("a"), zona("b")];
    const sinAcc = [
      ...evaluada("a", { demanda: 85, competencia: 80, costo: 72 }),
      ...evaluada("b", { demanda: 60, competencia: 90, costo: 50 }),
    ];
    const conAcc = [...sinAcc, resultado("a", "acceso_metro", 10), resultado("b", "acceso_metro", 99)];
    const cortada = calcularRanking(perfil(), zonas, sinAcc);
    const pesoCero = calcularRanking(perfil({ ...PESOS_DEMO, acceso_metro: 0 }), zonas, conAcc);
    expect(cortada.todas.map((z) => [z.zona, z.puntajeFinal])).toEqual(pesoCero.todas.map((z) => [z.zona, z.puntajeFinal]));
  });

  it("un puntaje no finito cuenta como dimensión faltante", () => {
    const zonas = [zona("a"), zona("b")];
    const sinAcc = [...evaluada("a", { demanda: 85, competencia: 80, costo: 72 }), ...evaluada("b", { demanda: 60, competencia: 90, costo: 50 })];
    const conNaN = [...sinAcc, resultado("a", "acceso_metro", Number.NaN)];
    expect(calcularRanking(perfil(), zonas, conNaN)).toEqual(calcularRanking(perfil(), zonas, sinAcc));
  });

  it("una zona sin ninguna dimensión ponderada queda con puntaje 0", () => {
    const r = calcularRanking(perfil(), [zona("a"), zona("b")], [normativa("a", true), ...evaluada("b", { demanda: 10 })]);
    expect(r.todas.map((z) => [z.zona, z.puntajeFinal])).toEqual([
      ["b", 50],
      ["a", 0],
    ]);
  });

  it("si solo faltan dimensiones con peso positivo, el puntaje es 0", () => {
    const r = calcularRanking(perfil({ demanda: 1, competencia: 0, costo: 0, acceso_metro: 0 }), [zona("a")], evaluada("a", { costo: 90 }));
    expect(r.todas[0].puntajeFinal).toBe(0);
  });
});

describe("calcularRanking: top 3", () => {
  it("devuelve las 3 mejores en orden desc y todas ordenadas", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const puntos = [30, 90, 60, 75, 10];
    const r = calcularRanking(
      perfil(),
      ids.map((id) => zona(id)),
      ids.flatMap((id, i) => evaluada(id, { demanda: puntos[i], competencia: puntos[i], costo: puntos[i], acceso_metro: puntos[i] })),
    );
    expect(r.todas.map((z) => z.zona)).toEqual(["b", "d", "c", "a", "e"]);
    expect(r.top.map((z) => z.zona)).toEqual(["b", "d", "c"]);
  });

  it("con menos de 3 zonas válidas devuelve solo las que hay", () => {
    const r = calcularRanking(perfil(), [zona("a"), zona("b"), zona("c")], [
      ...evaluada("a", COMPLETOS),
      ...evaluada("b", COMPLETOS, false),
      ...evaluada("c", { demanda: 20 }),
    ]);
    expect(r.top.map((z) => z.zona)).toEqual(["a", "c"]);
    expect(calcularRanking(perfil(), [], []).top).toEqual([]);
  });
});

describe("calcularRanking: empates y determinismo", () => {
  const iguales = { demanda: 70, competencia: 70, costo: 70, acceso_metro: 70 };

  it("ante empate, permitido va antes que ambiguo y luego por id ascendente", () => {
    const r = calcularRanking(perfil(), [zona("c"), zona("a"), zona("b"), zona("d")], [
      ...evaluada("c", iguales),
      ...evaluada("a", iguales, "ambiguo"),
      ...evaluada("b", iguales),
      ...evaluada("d", iguales, "ambiguo"),
    ]);
    expect(r.todas.map((z) => z.zona)).toEqual(["b", "c", "a", "d"]);
    expect(r.top.map((z) => z.zona)).toEqual(["b", "c"]);
  });

  it("el resultado no depende del orden de entrada", () => {
    const zonas = ["z1", "z2", "z3", "z4"].map((id) => zona(id));
    const resultados = [
      ...evaluada("z1", iguales),
      ...evaluada("z2", iguales),
      ...evaluada("z3", { ...iguales, demanda: 90 }),
      ...evaluada("z4", iguales, false),
    ];
    const base = calcularRanking(perfil(), zonas, resultados);
    const invertido = calcularRanking(perfil(), [...zonas].reverse(), [...resultados].reverse());
    expect(invertido).toEqual(base);
    expect(base.todas.map((z) => z.zona)).toEqual(["z3", "z1", "z2"]);
  });

  it("si llegan resultados duplicados para la misma dimensión vale el primero, e ignora zonas desconocidas", () => {
    const r = calcularRanking(perfil(), [zona("a")], [
      ...evaluada("a", COMPLETOS),
      resultado("a", "demanda", 0),
      normativa("a", false),
      ...evaluada("fantasma", COMPLETOS),
    ]);
    expect(r.todas.map((z) => z.zona)).toEqual(["a"]);
    expect(r.todas[0].resultados.find((x) => x.dimension === "demanda")!.puntaje).toBe(85);
    expect(r.descartadas).toEqual([]);
  });
});

describe("evaluadores mock (tests y Plan B)", () => {
  it("cumplen el contrato: un resultado por zona y dimensión, puntaje 0-100 y fuente marcada como dato de ejemplo", () => {
    const resultados = evaluarConMocks(perfil(), zonasMock);
    // Un resultado por factor del catálogo, más la normativa.
    expect(resultados).toHaveLength(zonasMock.length * (FACTORES.length + 1));
    for (const r of resultados) {
      expect(r.puntaje).toBeGreaterThanOrEqual(0);
      expect(r.puntaje).toBeLessThanOrEqual(100);
      expect(r.fuente.length).toBeGreaterThan(0);
      expect(r.fuente[0].nombre).toContain("dato de ejemplo");
      expect(r.fuente[0].fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const e of r.evidencia) expect(e.fuente.nombre).toContain("dato de ejemplo");
    }
  });

  it("la normativa mock se parametriza por reglas y prefijos de zona PRC", () => {
    const evaluar = crearEvaluadorNormativaMock({ reglas: { "Z-1": "ambiguo" }, prefijosNoPermitidos: ["ZI"] });
    const r = evaluar(perfil(), [zona("a", "Z-1"), zona("b", "ZI-2"), zona("c", "ZR-1"), zona("d")]) as ResultadoNormativa[];
    expect(r.map((x) => x.permitido)).toEqual(["ambiguo", false, true, "ambiguo"]);
  });

  it("son deterministas", () => {
    expect(evaluarConMocks(perfil(), zonasMock)).toEqual(evaluarConMocks(perfil(), zonasMock));
  });

  it("alimentan el motor de punta a punta: la zona residencial exclusiva se descarta y hay top 3", () => {
    const r = calcularRanking(perfil(), zonasMock, evaluarConMocks(perfil(), zonasMock));
    expect(r.top).toHaveLength(3);
    expect(r.todas.length + r.descartadas.length).toBe(zonasMock.length);
    const residencial = zonasMock.filter((z) => z.zonaPRC?.startsWith("ZR")).map((z) => z.id);
    expect(residencial.length).toBeGreaterThan(0);
    expect(r.descartadas.map((d) => d.zona).sort()).toEqual(residencial.sort());
    expect(r.descartadas[0].puntajeSinFiltro).toBeGreaterThan(0);
  });
});

describe("finalistas y vector de las descartadas", () => {
  const p = perfil({ demanda: 1, competencia: 0, costo: 0, acceso_metro: 0 });
  const permitidas = Array.from({ length: 10 }, (_, i) => `p${i}`);
  const zonas = [...permitidas, "amb", "prohibida"].map((id) => zona(id));
  const r = calcularRanking(p, zonas, [
    ...permitidas.flatMap((id, i) => evaluada(id, { demanda: 50 - i })),
    ...evaluada("amb", { demanda: 99 }, "ambiguo"),
    ...evaluada("prohibida", { demanda: 98, costo: 10 }, false),
  ]);

  it("los finalistas son las primeras 8 permitidas en orden, sin ambiguas, y empiezan por el top", () => {
    expect(r.todas[0].zona).toBe("amb");
    expect(elegirFinalistas(r.todas)).toEqual(permitidas.slice(0, 8));
    expect(elegirFinalistas(r.todas).slice(0, 3)).toEqual(r.top.map((z) => z.zona));
    expect(elegirFinalistas(r.todas, 2)).toEqual(["p0", "p1"]);
  });

  it("con menos de 8 permitidas devuelve las que hay", () => {
    expect(elegirFinalistas(r.todas.filter((z) => z.zona !== "p9" && z.zona !== "p8" && z.zona !== "p7"))).toHaveLength(7);
  });

  it("las descartadas traen el vector de puntajes igual que las rankeadas", () => {
    // demanda 98 es la 2.ª más alta de 12 valores → 100*10/11 = 90.9; costo pesa 0 → no aplica → 0
    expect(r.descartadas[0].puntajes).toEqual(pesosCon({ demanda: 90.9 }));
  });
});

describe("reescalarPorPercentil", () => {
  const pct = (valores: number[]) => [...reescalarPorPercentil(new Map(valores.map((v, i) => [`z${i}`, v]))).values()];

  it("lleva el mínimo a 0, el máximo a 100 y reparte el resto por posición", () => {
    expect(pct([10, 30, 20, 40, 50])).toEqual([0, 50, 25, 75, 100]);
  });

  it("los empates comparten puntaje y todos iguales dan 50", () => {
    expect(pct([5, 5, 9])).toEqual([25, 25, 100]);
    expect(pct([7, 7, 7])).toEqual([50, 50, 50]);
  });

  it("con un solo valor da 50 y sin valores no devuelve nada", () => {
    expect(pct([80])).toEqual([50]);
    expect(pct([])).toEqual([]);
  });

  it("solo depende del orden, no de la escala", () => {
    expect(pct([25, 26, 27])).toEqual(pct([0, 50, 100]));
  });
});

describe("calcularRanking: puesto sin filtro (W1)", () => {
  it("cuenta solo las zonas permitidas con más puntaje, aunque no le gane a la #1", () => {
    const r = calcularRanking(perfil({ demanda: 1 }), [zona("a"), zona("b"), zona("c"), zona("d")], [
      ...evaluada("a", { demanda: 90 }),
      ...evaluada("b", { demanda: 70 }, false),
      ...evaluada("c", { demanda: 50 }),
      ...evaluada("d", { demanda: 30 }, false),
    ]);
    expect(r.descartadas.map((d) => [d.zona, d.posicionSinFiltro])).toEqual([
      ["b", 2],
      ["d", 3],
    ]);
  });
});

describe("calcularRanking: factor sin dato (C1)", () => {
  it("una zona sin dato recibe percentil 50 y no entra al cálculo de percentiles de las demás", () => {
    const sinDato = (z: string): ResultadoEvaluador => ({ ...resultado(z, "costo", 50), sinDato: true });
    const r = calcularRanking(perfil({ costo: 1 }), [zona("a"), zona("b"), zona("c")], [
      normativa("a", true),
      resultado("a", "costo", 10),
      normativa("b", true),
      resultado("b", "costo", 90),
      normativa("c", true),
      sinDato("c"),
    ]);
    const p = Object.fromEntries(r.todas.map((z) => [z.zona, z.puntajes.costo]));
    expect(p).toEqual({ a: 0, b: 100, c: 50 });
    const c = r.todas.find((z) => z.zona === "c")!;
    expect(c.resultados.map((x) => x.dimension)).toEqual(["costo"]);
    expect(c.puntajeFinal).toBe(50);
  });
});
