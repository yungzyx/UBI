import { describe, expect, it } from "vitest";
import type { Evaluador, ResultadoEvaluador } from "@/lib/types";
import {
  analizarZonas,
  calcularRanking,
  DIMENSIONES,
  esResultadoNormativa,
  evaluadores,
  evaluarConMocks,
  evaluarZonas,
  FUENTE_MOCK,
  normalizarPesos,
  sumaPonderada,
} from "@/lib/motor";
import { evaluarAccesibilidad, evaluarCompetencia, evaluarCosto } from "@/lib/evaluadores";
import { zonasMock } from "@/lib/mock";
import {
  ARTICULO_UPR_ER,
  FUENTE_PRC_PROVIDENCIA,
  PERFIL_RESTAURANTE,
  PUNTAJES_PROVIDENCIA,
  registroProvidencia,
  ZONA_BARROS_BORGONO,
  ZONA_ZUSP,
  ZONAS_PROVIDENCIA,
} from "./fixtures/providencia-restaurante";

const porDimension = (rs: ResultadoEvaluador[], d: string) => rs.filter((r) => r.dimension === d);

describe("registro de evaluadores", () => {
  it("tiene exactamente un evaluador por dimensión", () => {
    expect(Object.keys(evaluadores).sort()).toEqual([...DIMENSIONES].sort());
  });

  it("competencia, costo y accesibilidad usan los evaluadores reales; normativa y demanda siguen en los mocks", () => {
    const rs = evaluarZonas(PERFIL_RESTAURANTE, zonasMock);
    const mocks = evaluarConMocks(PERFIL_RESTAURANTE, zonasMock);
    expect(porDimension(rs, "competencia")).toEqual(evaluarCompetencia(PERFIL_RESTAURANTE, zonasMock));
    expect(porDimension(rs, "costo")).toEqual(evaluarCosto(PERFIL_RESTAURANTE, zonasMock));
    expect(porDimension(rs, "accesibilidad")).toEqual(evaluarAccesibilidad(PERFIL_RESTAURANTE, zonasMock));
    for (const d of ["normativa", "demanda"]) expect(porDimension(rs, d)).toEqual(porDimension(mocks, d));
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
  const puntajeDe = (zona: string) =>
    sumaPonderada(
      {
        demanda: PUNTAJES_PROVIDENCIA.demanda[zona],
        competencia: PUNTAJES_PROVIDENCIA.competencia[zona],
        costo: PUNTAJES_PROVIDENCIA.costo[zona],
        accesibilidad: PUNTAJES_PROVIDENCIA.accesibilidad[zona],
      },
      pesos,
    );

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

  it("su puntajeSinFiltro es el de la suma ponderada y supera a todas las zonas del top", () => {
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
