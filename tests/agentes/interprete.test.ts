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

const TEXTO = "Quiero abrir un restaurante de comida peruana para familias jóvenes en Providencia, con un arriendo de hasta 1,8 millones y unos 60 m2.";

const salidaValida = {
  giro: "restaurante",
  descripcionGiro: "Restaurante de comida peruana",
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
      giro: "restaurante",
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
    const texto = "Quiero un restaurante para oficinistas";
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
    const r1 = await interpretar("Quiero un restaurante de 60 m2", { llm: llmFalso(JSON.stringify(salidaValida)) });
    expect(r1.perfil.presupuestoArriendoMensualCLP).toBeUndefined();
    expect(r1.perfil.superficieMinM2).toBe(60);
    const r2 = await interpretar("Restaurante con arriendo de 700 mil", { llm: llmFalso(JSON.stringify(salidaValida)) });
    expect(r2.perfil.presupuestoArriendoMensualCLP).toBe(700_000);
    expect(r2.perfil.superficieMinM2).toBeUndefined();
  });

  it("no descarta un perfil válido porque el LLM agregue cifras con otro formato", async () => {
    const salida = { ...salidaValida, presupuestoArriendoMensualCLP: "1.800.000", superficieMinM2: 0 };
    const r = await interpretar(TEXTO, { llm: llmFalso(JSON.stringify(salida)) });
    expect(r.origen).toBe("llm");
    expect(r.perfil.presupuestoArriendoMensualCLP).toBe(1_800_000);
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
      giro: "restaurante",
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
    ["JSON roto", "{ giro: restaurante"],
    ["giro fuera del catálogo", JSON.stringify({ ...salidaValida, giro: "ferreteria" })],
    ["pesos negativos", JSON.stringify({ ...salidaValida, pesos: { ...salidaValida.pesos, costo: -1 } })],
    ["falta un campo", JSON.stringify({ giro: "restaurante" })],
  ])("cae al fallback si la salida no valida: %s", async (_caso, respuesta) => {
    const r = await interpretar(TEXTO, { llm: llmFalso(respuesta) });
    expect(r).toMatchObject({ origen: "fallback", motivoFallback: "salida-invalida" });
    expect(r.perfil.giro).toBe("restaurante");
  });

  it("usa por defecto la comuna y el giro del demo (YUN-3)", () => {
    expect(CONFIG_DEMO).toMatchObject({ comuna: "Providencia", giroPorDefecto: "restaurante" });
    expect(interpretarSinLLM("Busco un local para mi negocio").giro).toBe("restaurante");
  });

  const configVariosGiros: ConfigDemo = {
    ...CONFIG_DEMO,
    giroPorDefecto: "panaderia",
    giros: {
      ...CONFIG_DEMO.giros,
      panaderia: {
        codigo: "panaderia",
        nombre: "panadería",
        descripcion: "Panadería",
        palabrasClave: ["panaderia"],
        publicoPorDefecto: ["residentes"],
        pesosPorDefecto: { demanda: 0.5, competencia: 0.2, costo: 0.2, accesibilidad: 0.1 },
      },
      jardin_infantil: {
        codigo: "jardin_infantil",
        nombre: "jardín infantil",
        descripcion: "Jardín infantil",
        palabrasClave: ["jardin infantil", "sala cuna"],
        publicoPorDefecto: ["familias_jovenes"],
        pesosPorDefecto: { demanda: 0.45, competencia: 0.2, costo: 0.15, accesibilidad: 0.2 },
      },
    },
  };

  it("con un catálogo parametrizado detecta el giro y su público por defecto", () => {
    const p = interpretarSinLLM("Quiero abrir un jardín infantil", configVariosGiros);
    expect(p.giro).toBe("jardin_infantil");
    expect(p.publicoObjetivo).toEqual(["familias_jovenes"]);
  });

  it("sin palabras clave usa el giro por defecto de la configuración", () => {
    const p = interpretarSinLLM("Busco un local para mi negocio", configVariosGiros);
    expect(p.giro).toBe("panaderia");
    expect(p.pesos).toEqual(configVariosGiros.giros.panaderia.pesosPorDefecto);
  });

  it("sube el peso de las prioridades que nombra el usuario y los pesos suman 1", () => {
    const base = interpretarSinLLM("Un restaurante");
    const p = interpretarSinLLM("Un restaurante barato, cerca del metro");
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
    expect(extraerCifras("Quiero un restaurante a 200 metros del metro Manuel Montt, con arriendo de 700 mil")).toEqual({
      presupuesto: 700_000,
      superficie: undefined,
    });
    expect(extraerCifras("un local de 80 metros cuadrados").superficie).toBe(80);
    expect(extraerCifras("un local de 60 metros").superficie).toBe(60);
    expect(extraerCifras("local de 60 mts, a unos 300 metros del metro").superficie).toBe(60);
    expect(extraerCifras("a 300 metros del metro, local de 60 metros").superficie).toBe(60);
    expect(extraerCifras("busco un local en un radio de 300 metros").superficie).toBeUndefined();
    expect(extraerCifras("300 metros hasta la estación, local de 60 metros").superficie).toBe(60);
    expect(extraerCifras("un local de unos 70 metros").superficie).toBe(70);
    expect(extraerCifras("un local de 8 metros de frente").superficie).toBeUndefined();
    expect(extraerCifras("busco un local de 300 metros de la estación").superficie).toBeUndefined();
    expect(extraerCifras("busco un local de 300 metros a la estación").superficie).toBeUndefined();
    expect(extraerCifras("busco un local de 60 metros a 400 mil al mes")).toEqual({ presupuesto: 400_000, superficie: 60 });
    expect(extraerCifras("un local de 60 metros hasta 500 mil").superficie).toBe(60);
    expect(extraerCifras("local de 60 mts a 300 metros del metro").superficie).toBe(60);
    expect(extraerCifras("un local de 60 metros hasta 300 metros del metro").superficie).toBe(60);
    expect(extraerCifras("un local de 300 metros a una cuadra del metro").superficie).toBeUndefined();
    expect(extraerCifras("un local de 300 metros a 2 cuadras del metro").superficie).toBeUndefined();
    expect(extraerCifras("un local de 300 metros a cinco minutos del metro").superficie).toBeUndefined();
    expect(extraerCifras("un local de 60 metros hasta un millón")).toEqual({ presupuesto: 1_000_000, superficie: 60 });
    expect(extraerCifras("un local de 60 metros a un millón y medio")).toEqual({ presupuesto: 1_500_000, superficie: 60 });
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
