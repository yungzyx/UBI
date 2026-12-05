import { describe, expect, it } from "vitest";
import { CONFIG_DEMO, type ConfigDemo } from "@/lib/agentes/config";
import {
  extraerCifras,
  interpretar,
  interpretarSinLLM,
  normalizarPesos,
  PerfilSchema,
} from "@/lib/agentes/interprete";
import { ErrorLLM } from "@/lib/agentes/llm";
import { llmFalso, llmQueFalla } from "./llm-falso";

const TEXTO = "Quiero abrir una cafetería de especialidad para familias jóvenes, con un arriendo de hasta 1,8 millones y unos 60 m2.";

const salidaValida = {
  giro: "cafeteria",
  descripcionGiro: "Cafetería de especialidad",
  publicoObjetivo: ["familias_jovenes"],
  presupuestoArriendoMensualCLP: 1_800_000,
  superficieMinM2: 60,
  pesos: { demanda: 0.5, competencia: 0.2, costo: 0.2, accesibilidad: 0.1 },
};

const sumaPesos = (p: Record<string, number>) => Object.values(p).reduce((s, x) => s + x, 0);

describe("interpretar con LLM", () => {
  it("devuelve el perfil del LLM validado con Zod", async () => {
    const llm = llmFalso(JSON.stringify(salidaValida));
    const r = await interpretar(TEXTO, { llm });
    expect(r.origen).toBe("llm");
    expect(PerfilSchema.parse(r.perfil)).toEqual(r.perfil);
    expect(r.perfil).toMatchObject({
      giro: "cafeteria",
      publicoObjetivo: ["familias_jovenes"],
      presupuestoArriendoMensualCLP: 1_800_000,
      superficieMinM2: 60,
      textoOriginal: TEXTO,
    });
    expect(llm.llamadas[0].sistema).toContain(CONFIG_DEMO.comuna);
  });

  it("acepta JSON envuelto en cercas de markdown y normaliza pesos que no suman 1", async () => {
    const salida = { ...salidaValida, pesos: { demanda: 3, competencia: 1, costo: 1, accesibilidad: 1 } };
    const r = await interpretar(TEXTO, { llm: llmFalso("```json\n" + JSON.stringify(salida) + "\n```") });
    expect(r.origen).toBe("llm");
    expect(sumaPesos(r.perfil.pesos)).toBeCloseTo(1, 10);
    expect(r.perfil.pesos.demanda).toBe(0.5);
  });

  it("descarta cifras que el LLM inventa cuando el texto no trae ninguna", async () => {
    const texto = "Quiero una cafetería para oficinistas";
    const r = await interpretar(texto, { llm: llmFalso(JSON.stringify(salidaValida)) });
    expect(r.perfil.presupuestoArriendoMensualCLP).toBeUndefined();
    expect(r.perfil.superficieMinM2).toBeUndefined();
  });

  it("prefiere la cifra que calcula el código a la del LLM", async () => {
    const salida = { ...salidaValida, presupuestoArriendoMensualCLP: 18_000_000 };
    const r = await interpretar(TEXTO, { llm: llmFalso(JSON.stringify(salida)) });
    expect(r.perfil.presupuestoArriendoMensualCLP).toBe(1_800_000);
  });

  it("descarta la cifra inventada aunque el texto traiga otra cifra", async () => {
    const r1 = await interpretar("Quiero una cafetería de 60 m2", { llm: llmFalso(JSON.stringify(salidaValida)) });
    expect(r1.perfil.presupuestoArriendoMensualCLP).toBeUndefined();
    expect(r1.perfil.superficieMinM2).toBe(60);
    const r2 = await interpretar("Cafetería con arriendo de 700 mil", { llm: llmFalso(JSON.stringify(salidaValida)) });
    expect(r2.perfil.presupuestoArriendoMensualCLP).toBe(700_000);
    expect(r2.perfil.superficieMinM2).toBeUndefined();
  });

  it("filtra públicos fuera del catálogo", async () => {
    const salida = { ...salidaValida, publicoObjetivo: ["familias_jovenes", "marcianos"] };
    const r = await interpretar(TEXTO, { llm: llmFalso(JSON.stringify(salida)) });
    expect(r.perfil.publicoObjetivo).toEqual(["familias_jovenes"]);
  });
});

describe("fallback determinista", () => {
  it("sin LLM configurado usa palabras clave", async () => {
    const r = await interpretar(TEXTO, { llm: null });
    expect(r).toMatchObject({ origen: "fallback", motivoFallback: "sin-llm" });
    expect(r.perfil).toMatchObject({
      giro: "cafeteria",
      publicoObjetivo: ["familias_jovenes"],
      presupuestoArriendoMensualCLP: 1_800_000,
      superficieMinM2: 60,
    });
  });

  it("cae al fallback si el LLM falla", async () => {
    const r = await interpretar(TEXTO, { llm: llmQueFalla(new ErrorLLM("timeout", "red")) });
    expect(r).toMatchObject({ origen: "fallback", motivoFallback: "error-llm" });
    expect(PerfilSchema.safeParse(r.perfil).success).toBe(true);
  });

  it.each([
    ["no es JSON", "lo siento, no puedo"],
    ["JSON roto", "{ giro: cafeteria"],
    ["giro fuera del catálogo", JSON.stringify({ ...salidaValida, giro: "ferreteria" })],
    ["pesos negativos", JSON.stringify({ ...salidaValida, pesos: { ...salidaValida.pesos, costo: -1 } })],
    ["falta un campo", JSON.stringify({ giro: "cafeteria" })],
  ])("cae al fallback si la salida no valida: %s", async (_caso, respuesta) => {
    const r = await interpretar(TEXTO, { llm: llmFalso(respuesta) });
    expect(r).toMatchObject({ origen: "fallback", motivoFallback: "salida-invalida" });
    expect(r.perfil.giro).toBe("cafeteria");
  });

  it("detecta otro giro del catálogo y el público por defecto del giro", () => {
    const p = interpretarSinLLM("Quiero abrir un jardín infantil");
    expect(p.giro).toBe("jardin_infantil");
    expect(p.publicoObjetivo).toEqual(["familias_jovenes"]);
  });

  it("sin palabras clave usa el giro por defecto de la configuración", () => {
    const config: ConfigDemo = { ...CONFIG_DEMO, giroPorDefecto: "panaderia" };
    const p = interpretarSinLLM("Busco un local para mi negocio", config);
    expect(p.giro).toBe("panaderia");
    expect(p.pesos).toEqual(config.giros.panaderia.pesosPorDefecto);
  });

  it("sube el peso de las prioridades que nombra el usuario y los pesos suman 1", () => {
    const base = interpretarSinLLM("Una cafetería");
    const p = interpretarSinLLM("Una cafetería barata, cerca del metro");
    expect(p.pesos.costo).toBeGreaterThan(base.pesos.costo);
    expect(p.pesos.accesibilidad).toBeGreaterThan(base.pesos.accesibilidad);
    expect(sumaPesos(p.pesos)).toBeCloseTo(1, 10);
  });

  it("falla fuerte si el giro por defecto no está en el catálogo", () => {
    expect(() => interpretarSinLLM("hola", { ...CONFIG_DEMO, giroPorDefecto: "x" })).toThrow();
  });
});

describe("extraerCifras", () => {
  it.each([
    ["hasta 1,8 millones", 1_800_000],
    ["máximo 900 mil al mes", 900_000],
    ["unas 800 lucas", 800_000],
    ["$1.200.000 mensuales", 1_200_000],
    ["presupuesto de 750.000", 750_000],
    ["un millón y medio", 1_500_000],
    ["hasta 1 millón y medio", 1_500_000],
    ["2 millones y medio", 2_500_000],
    ["dos millones", 2_000_000],
    ["medio millón", 500_000],
  ])("presupuesto en «%s»", (texto, esperado) => {
    expect(extraerCifras(texto).presupuesto).toBe(esperado);
  });

  it("separa superficie de presupuesto", () => {
    expect(extraerCifras("local de 45 m² con arriendo de 700 mil")).toEqual({ presupuesto: 700_000, superficie: 45 });
  });

  it("no confunde una distancia en metros con la superficie", () => {
    expect(extraerCifras("Quiero una cafetería a 200 metros del metro, con arriendo de 700 mil")).toEqual({
      presupuesto: 700_000,
      superficie: undefined,
    });
    expect(extraerCifras("un local de 80 metros cuadrados").superficie).toBe(80);
  });

  it("ignora números chicos que no son plata", () => {
    expect(extraerCifras("quiero 2 locales").presupuesto).toBeUndefined();
  });
});

describe("normalizarPesos", () => {
  it("suma exactamente 1 tras redondear", () => {
    const p = normalizarPesos({ demanda: 1, competencia: 1, costo: 1, accesibilidad: 0 });
    expect(sumaPesos(p)).toBeCloseTo(1, 10);
  });

  it("reparte igual si todo es 0", () => {
    expect(normalizarPesos({ demanda: 0, competencia: 0, costo: 0, accesibilidad: 0 })).toEqual({
      demanda: 0.25,
      competencia: 0.25,
      costo: 0.25,
      accesibilidad: 0.25,
    });
  });
});
