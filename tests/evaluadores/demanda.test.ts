import { describe, expect, it } from "vitest";
import datosReales from "../../data/demanda-ine.json";
import { MAPEO_PUBLICOS, PUNTAJE_NEUTRO_DEMANDA, VARIABLES_CENSO, agregarVecindario, crearEvaluadorDemanda, evaluarDemanda, parsearDemandaIne } from "@/lib/evaluadores";
import { DEMANDA_INVENTADA, perfil, zona } from "./fixture-demanda";

const tabla = parsearDemandaIne(DEMANDA_INVENTADA);
const evaluar = crearEvaluadorDemanda(tabla);
const puntajes = (publicos: string[], ids: string[]) =>
  Object.fromEntries(evaluar(perfil(publicos), ids.map(zona)).map((r) => [r.zona, r.puntaje]));

describe("evaluarDemanda (fixture inventado)", () => {
  it("normaliza min-max en la comuna: 0, 50 y 100", () => {
    expect(puntajes(["familias_jovenes"], ["z-baja", "z-media", "z-alta"])).toEqual({ "z-baja": 0, "z-media": 50, "z-alta": 100 });
  });

  it("normaliza contra toda la comuna, no solo contra las zonas evaluadas", () => {
    expect(puntajes(["familias_jovenes"], ["z-media"])).toEqual({ "z-media": 50 });
  });

  it("evidencia con cifra, unidad y fuente con detalle de la variable", () => {
    const [r] = evaluar(perfil(["familias_jovenes"]), [zona("z-alta")]);
    expect(r).toMatchObject({ zona: "z-alta", dimension: "demanda", fuente: [DEMANDA_INVENTADA.fuente] });
    expect(r.evidencia).toEqual([{
      dato: "Personas de 0 a 5 años (dato de ejemplo)",
      valor: 110,
      unidad: "personas",
      fuente: { ...DEMANDA_INVENTADA.fuente, detalle: "Columna EDAD_0A5 (inventada); mín. 10 y máx. 110 en Comuna Ficticia (fixture inventado)" },
    }]);
  });

  it("suma varias variables de un público", () => {
    const [r] = evaluar(perfil(["ninos"]), [zona("z-alta")]);
    expect(r.evidencia[0]).toMatchObject({ valor: 150, dato: expect.stringContaining("0 a 5 años + Personas de 6 a 13") });
    expect(r.puntaje).toBe(100);
  });

  it("público sin mapeo: neutro y queda en la evidencia", () => {
    const [r] = evaluar(perfil(["trabajadores_oficina"]), [zona("z-alta")]);
    expect(r.puntaje).toBe(PUNTAJE_NEUTRO_DEMANDA);
    expect(r.evidencia[0]).toMatchObject({ valor: "sin dato", dato: expect.stringContaining("trabajadores_oficina") });
    expect(r.evidencia[0].fuente.detalle).toContain("Sin mapeo");
  });

  it("públicos con nombre de propiedad heredada: neutros, sin lanzar", () => {
    for (const p of ["constructor", "toString", "__proto__"]) {
      const [r] = evaluar(perfil([p]), [zona("z-alta")]);
      expect(r.puntaje).toBe(PUNTAJE_NEUTRO_DEMANDA);
      expect(r.evidencia[0].fuente.detalle).toContain("Sin mapeo");
    }
  });

  it("promedia los públicos, el sin mapeo cuenta como neutro", () => {
    expect(puntajes(["familias_jovenes", "trabajadores_oficina"], ["z-alta", "z-baja"])).toEqual({ "z-alta": 75, "z-baja": 25 });
    expect(puntajes(["familias_jovenes", "adultos_mayores"], ["z-baja"])).toEqual({ "z-baja": 50 });
  });

  it("variable mapeada pero no cargada: neutro", () => {
    const [r] = evaluar(perfil(["jovenes"]), [zona("z-alta")]);
    expect(r.puntaje).toBe(PUNTAJE_NEUTRO_DEMANDA);
    expect(r.evidencia[0].dato).toContain("no está en los datos");
  });

  it("zona sin datos o sin la variable: neutro", () => {
    expect(puntajes(["familias_jovenes"], ["z-inexistente", "z-incompleta"])).toEqual({ "z-inexistente": 50, "z-incompleta": 50 });
  });

  it("todas las zonas iguales: neutro, sin dividir por cero", () => {
    expect(puntajes(["escolares"], ["z-baja", "z-alta"])).toEqual({ "z-baja": 50, "z-alta": 50 });
    const [r] = evaluar(perfil(["escolares"]), [zona("z-alta")]);
    expect(r.evidencia[0].valor).toBe(80);
  });

  it("perfil sin públicos: neutro con evidencia", () => {
    const [r] = evaluar(perfil([]), [zona("z-alta")]);
    expect(r.puntaje).toBe(50);
    expect(r.evidencia).toHaveLength(1);
  });

  it("todo puntaje queda en 0-100", () => {
    for (const p of Object.keys(MAPEO_PUBLICOS)) {
      for (const r of evaluar(perfil([p]), DEMANDA_INVENTADA.zonas.map((z) => zona(z.zona)))) {
        expect(r.puntaje).toBeGreaterThanOrEqual(0);
        expect(r.puntaje).toBeLessThanOrEqual(100);
      }
    }
  });
});

describe("esquema de data/demanda-ine.json", () => {
  it("el archivo del repo cumple el esquema y da neutro", () => {
    expect(() => parsearDemandaIne(datosReales)).not.toThrow();
    expect(evaluarDemanda(perfil(["familias_jovenes"]), [zona("x")])[0].puntaje).toBe(PUNTAJE_NEUTRO_DEMANDA);
  });

  it("todo código de MAPEO_PUBLICOS es una variable declarada en el esquema", () => {
    for (const [publico, codigos] of Object.entries(MAPEO_PUBLICOS)) {
      expect(codigos.length, publico).toBeGreaterThan(0);
      for (const c of codigos) expect(VARIABLES_CENSO, `${publico} → ${c}`).toContain(c);
    }
  });

  it("rechaza códigos de variable fuera del esquema", () => {
    const mala = structuredClone(DEMANDA_INVENTADA);
    mala.variables[0].codigo = "personas_6_14";
    expect(() => parsearDemandaIne(mala)).toThrow();
  });

  it("rechaza variables no declaradas, negativos y zonas duplicadas", () => {
    const noDeclarada = structuredClone(DEMANDA_INVENTADA);
    (noDeclarada.zonas[0].valores as Record<string, number>).otra = 1;
    expect(() => parsearDemandaIne(noDeclarada)).toThrow(/no declarada/);
    const negativo = structuredClone(DEMANDA_INVENTADA);
    negativo.zonas[0].valores.personas_0_5 = -1;
    expect(() => parsearDemandaIne(negativo)).toThrow();
    const dup = structuredClone(DEMANDA_INVENTADA);
    dup.zonas.push(dup.zonas[0]);
    expect(() => parsearDemandaIne(dup)).toThrow(/duplicada/);
  });
});

describe("agregarVecindario (fixture inventado)", () => {
  // z-baja y z-media a ~110 m; z-incompleta a ~110 m de z-baja; z-alta a ~2 km de todas
  const centroides = new Map<string, [number, number]>([
    ["z-baja", [-70.6, -33.43]],
    ["z-media", [-70.6, -33.429]],
    ["z-incompleta", [-70.6, -33.431]],
    ["z-alta", [-70.58, -33.43]],
  ]);
  const vecindario = agregarVecindario(tabla, centroides, 400);
  const valores = (id: string) => vecindario.zonas.find((z) => z.zona === id)!.valores;

  it("cada zona suma las zonas a 400 m o menos, ella incluida", () => {
    expect(valores("z-baja")).toEqual({ personas_0_5: 70, personas_6_13: 80, personas_14_17: 80, personas_60_mas: 480 });
    expect(valores("z-alta")).toEqual(DEMANDA_INVENTADA.zonas[2].valores);
  });

  it("redondea a personas enteras (la población viene repartida por superficie)", () => {
    const fraccion = parsearDemandaIne({ ...DEMANDA_INVENTADA, zonas: [{ zona: "z-baja", valores: { personas_0_5: 10.4 } }, { zona: "z-media", valores: { personas_0_5: 0.3 } }] });
    expect(agregarVecindario(fraccion, centroides, 400).zonas[0].valores).toEqual({ personas_0_5: 11 });
  });

  it("con radio chico cada zona queda con sus propios valores", () => {
    const solo = agregarVecindario(tabla, centroides, 10);
    expect(solo.zonas.map((z) => z.valores)).toEqual(tabla.zonas.map((z) => z.valores));
  });

  it("deja fuera las zonas sin centroide y anota el radio en las variables", () => {
    const parcial = agregarVecindario(tabla, new Map([["z-alta", [-70.58, -33.43] as [number, number]]]), 400);
    expect(parcial.zonas.map((z) => z.zona)).toEqual(["z-alta"]);
    expect(vecindario.variables[0].nombre).toBe("Personas de 0 a 5 años a 400 m o menos");
    expect(vecindario.variables[0].detalle).toContain("400 m");
  });

  it("el evaluador sobre la tabla de vecindario cita el radio en la evidencia", () => {
    const [r] = crearEvaluadorDemanda(vecindario)(perfil(["familias_jovenes"]), [zona("z-baja")]);
    expect(r.evidencia[0]).toMatchObject({ valor: 70, dato: expect.stringContaining("a 400 m o menos") });
  });
});
