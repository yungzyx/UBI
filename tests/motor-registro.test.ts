import { describe, expect, it, vi } from "vitest";
import type { Evaluador, ResultadoEvaluador } from "@/lib/types";
import {
  analizarZonas,
  calcularRanking,
  esResultadoNormativa,
  evaluadores,
  evaluarZonas,
  FUENTE_MOCK,
  normalizarPesos,
  sumaPonderada,
} from "@/lib/motor";
import {
  evaluarAccesoBusesGtfs,
  evaluarAccesoMetroGtfs,
  evaluarAccesoVehicular,
  evaluarAtractores,
  evaluarCompetenciaOsm,
  evaluarCostoSii,
  evaluarDemandaCenso,
} from "@/lib/evaluadores";
import { FACTORES } from "@/lib/factores";
import { evaluarNormativa } from "@/lib/normativa";
import { zonasMock } from "@/lib/mock";
import {
  ARTICULO_UPR_ER,
  FUENTE_PRC_PROVIDENCIA,
  PERFIL_RESTAURANTE,
  registroProvidencia,
  ZONA_BARROS_BORGONO,
  ZONA_ZUSP,
  ZONAS_PROVIDENCIA,
} from "./fixtures/providencia-restaurante";

const porDimension = (rs: ResultadoEvaluador[], d: string) => rs.filter((r) => r.dimension === d);
/** Normativa y los 4 factores con peso del perfil de prueba. */
const DIMENSIONES = ["normativa", "demanda", "competencia", "costo", "acceso_metro"];

describe("registro de evaluadores", () => {
  it("tiene exactamente un evaluador por factor del catálogo, más la normativa", () => {
    expect(Object.keys(evaluadores).sort()).toEqual(["normativa", ...FACTORES].sort());
  });

  it("solo corre los factores con peso > 0", () => {
    const rs = evaluarZonas(PERFIL_RESTAURANTE, zonasMock);
    expect(new Set(rs.map((r) => r.dimension))).toEqual(new Set(DIMENSIONES));
  });

  it("usa los evaluadores reales en todas las dimensiones", () => {
    expect(evaluadores.normativa).toBe(evaluarNormativa);
    expect(evaluadores.competencia).toBe(evaluarCompetenciaOsm);
    expect(evaluadores.atractores).toBe(evaluarAtractores);
    expect(evaluadores.acceso_vehicular).toBe(evaluarAccesoVehicular);
  });

  it("los factores con caché por zona entregan lo mismo que el evaluador real, también la segunda vez", () => {
    const zonas = ZONAS_PROVIDENCIA.slice(0, 40);
    const conPresupuesto = { ...PERFIL_RESTAURANTE, presupuestoArriendoMensualCLP: 1_500_000 };
    const pares: [Evaluador, Evaluador][] = [
      [evaluadores.demanda, evaluarDemandaCenso],
      [evaluadores.costo, evaluarCostoSii],
      [evaluadores.acceso_metro, evaluarAccesoMetroGtfs],
      [evaluadores.acceso_buses, evaluarAccesoBusesGtfs],
    ];
    for (const [conCache, real] of pares) {
      for (const perfil of [PERFIL_RESTAURANTE, conPresupuesto]) {
        const esperado = real(perfil, zonas);
        expect(conCache(perfil, zonas)).toEqual(esperado);
        expect(conCache(perfil, zonas)).toEqual(esperado);
        expect(conCache(perfil, zonas.slice(5, 9))).toEqual(esperado.slice(5, 9));
      }
    }
  });

  it("la caché de Demanda distingue radio y públicos", () => {
    const zonas = ZONAS_PROVIDENCIA.slice(0, 10);
    const conRadio = (radioM: number) => ({
      ...PERFIL_RESTAURANTE,
      factores: {
        ...PERFIL_RESTAURANTE.factores!,
        parametros: { ...PERFIL_RESTAURANTE.factores?.parametros, demanda: { publicos: ["adultos_jovenes"], radioM } },
      },
    });
    for (const perfil of [conRadio(400), conRadio(1200), PERFIL_RESTAURANTE]) {
      expect(evaluadores.demanda(perfil, zonas)).toEqual(evaluarDemandaCenso(perfil, zonas));
    }
  });

  it("entrega un resultado por zona y dimensión, con la normativa como ResultadoNormativa", () => {
    const rs = evaluarZonas(PERFIL_RESTAURANTE, zonasMock);
    expect(rs).toHaveLength(zonasMock.length * DIMENSIONES.length);
    for (const d of DIMENSIONES) expect(porDimension(rs, d).map((r) => r.zona)).toEqual(zonasMock.map((z) => z.id));
    expect(porDimension(rs, "normativa").every(esResultadoNormativa)).toBe(true);
  });

  it("cambiar la línea de una dimensión solo cambia esa dimensión", () => {
    const demandaFija: Evaluador = (_perfil, zonas) =>
      zonas.map((z) => ({ zona: z.id, dimension: "demanda", puntaje: 42, evidencia: [], fuente: [FUENTE_MOCK] }));
    const base = evaluarZonas(PERFIL_RESTAURANTE, zonasMock);
    const cambiado = evaluarZonas(PERFIL_RESTAURANTE, zonasMock, { ...evaluadores, demanda: demandaFija });
    expect(porDimension(cambiado, "demanda").every((r) => r.puntaje === 42)).toBe(true);
    for (const d of DIMENSIONES.filter((x) => x !== "demanda")) {
      expect(porDimension(cambiado, d)).toEqual(porDimension(base, d));
    }
  });

  it("si un departamento ponderado falla, el análisis sigue sin él", () => {
    const roto: Evaluador = () => {
      throw new Error("datos corruptos");
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const registro = registroProvidencia();
    const r = analizarZonas(PERFIL_RESTAURANTE, ZONAS_PROVIDENCIA, { ...registro, costo: roto });
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
    expect(r.top).toHaveLength(3);
    for (const z of r.todas) expect(z.resultados.map((x) => x.dimension)).not.toContain("costo");
    const pesosSinCosto = { ...PERFIL_RESTAURANTE.pesos, costo: 0 };
    const pesoCero = analizarZonas({ ...PERFIL_RESTAURANTE, pesos: pesosSinCosto }, ZONAS_PROVIDENCIA, registro);
    const orden = (x: typeof r) => x.todas.map((z) => [z.zona, z.puntajeFinal]);
    expect(orden(r)).toEqual(orden(pesoCero));
  });

  it("si falla Normativa, el error se propaga (sin normativa no se recomienda nada)", () => {
    const rota = () => {
      throw new Error("PRC no disponible");
    };
    expect(() => analizarZonas(PERFIL_RESTAURANTE, ZONAS_PROVIDENCIA, { ...registroProvidencia(), normativa: rota })).toThrow(
      "PRC no disponible",
    );
  });

  it("analizarZonas = calcularRanking sobre evaluarZonas", () => {
    const registro = registroProvidencia();
    expect(analizarZonas(PERFIL_RESTAURANTE, ZONAS_PROVIDENCIA, registro)).toEqual(
      calcularRanking(PERFIL_RESTAURANTE, ZONAS_PROVIDENCIA, evaluarZonas(PERFIL_RESTAURANTE, ZONAS_PROVIDENCIA, registro)),
    );
  });
});

describe("caso whoa de punta a punta: restaurante en Providencia (fixture)", () => {
  const ranking = analizarZonas(PERFIL_RESTAURANTE, ZONAS_PROVIDENCIA, registroProvidencia());
  const pesos = normalizarPesos(PERFIL_RESTAURANTE.pesos);
  const puntajeDe = (zona: string) => {
    const z = [...ranking.todas, ...ranking.descartadas].find((x) => x.zona === zona)!;
    return sumaPonderada(z.puntajes, pesos);
  };

  it("sin filtro normativo, Barros Borgoño sería la mejor zona", () => {
    const sinFiltro = analizarZonas(
      PERFIL_RESTAURANTE,
      ZONAS_PROVIDENCIA,
      registroProvidencia({ "UpR/Er": { permitido: true }, ZUSP: { permitido: true } }),
    );
    expect(sinFiltro.descartadas).toEqual([]);
    expect(sinFiltro.top[0].zona).toBe(ZONA_BARROS_BORGONO);
  });

  it("descarta Barros Borgoño (UpR/Er) por el Art. 6.2.14, cuadro 34, y la destaca primera", () => {
    expect(ranking.todas.map((z) => z.zona)).not.toContain(ZONA_BARROS_BORGONO);
    expect(ranking.descartadas).toHaveLength(1);
    const [whoa] = ranking.descartadas;
    expect(whoa.zona).toBe(ZONA_BARROS_BORGONO);
    expect(whoa.normativa.permitido).toBe(false);
    expect(whoa.normativa.articulo).toBe(ARTICULO_UPR_ER);
    expect(whoa.normativa.razon).toMatch(/restaurantes diurnos y nocturnos, salvo como complemento de hoteles/);
    expect(whoa.normativa.fuente).toEqual([FUENTE_PRC_PROVIDENCIA]);
  });

  it("su puntajeSinFiltro es la suma ponderada de su vector y supera a todas las zonas del top", () => {
    const [whoa] = ranking.descartadas;
    expect(whoa.puntajeSinFiltro).toBe(puntajeDe(ZONA_BARROS_BORGONO));
    expect(ranking.top).toHaveLength(3);
    for (const z of ranking.top) expect(whoa.puntajeSinFiltro).toBeGreaterThan(z.puntajeFinal);
  });

  it("la zona ZUSP queda «ambiguo»: sigue en `todas` sin penalización, derivada a la DOM, pero no entra al top", () => {
    expect(ranking.descartadas.map((d) => d.zona)).not.toContain(ZONA_ZUSP);
    const zusp = ranking.todas.find((z) => z.zona === ZONA_ZUSP);
    expect(zusp).toBeDefined();
    expect(zusp!.normativa.permitido).toBe("ambiguo");
    expect(zusp!.normativa.razon).toMatch(/DOM/);
    expect(zusp!.normativa.articulo).toBeUndefined();
    expect(zusp!.puntajeFinal).toBe(puntajeDe(ZONA_ZUSP));
    expect(ranking.todas[0].zona).toBe(ZONA_ZUSP);
    expect(ranking.top.map((z) => z.zona)).not.toContain(ZONA_ZUSP);
  });

  it("todas las zonas quedan en `todas` o en descartadas, y el top son solo las permitidas mejor puntuadas", () => {
    expect(ranking.todas.length + ranking.descartadas.length).toBe(ZONAS_PROVIDENCIA.length);
    expect(ranking.top.map((z) => z.zona)).toEqual(["fixture-prov-c1", "fixture-prov-c2", "fixture-prov-c3"]);
    expect(ranking.top.every((z) => z.normativa.permitido === true)).toBe(true);
  });
});
