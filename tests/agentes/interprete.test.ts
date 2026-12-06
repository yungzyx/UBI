import { describe, expect, it } from "vitest";
import { CONFIG_DEMO } from "@/lib/agentes/config";
import {
  extraerCifras,
  interpretar,
  interpretarSinLLM,
  normalizarPesos,
  PerfilSchema,
} from "@/lib/agentes/interprete";
import { ErrorLLM } from "@/lib/agentes/llm";
import { FACTORES, FACTORES_BASE, factoresElegidos } from "@/lib/factores";
import { pesosCon } from "../helpers/perfil";
import { llmFalso, llmQueFalla } from "./llm-falso";

const TEXTO = "Quiero abrir un restaurante de comida peruana para familias jóvenes en Providencia, con poca competencia, un arriendo de hasta 1,8 millones y unos 60 m2.";

const salidaValida = {
  giro: "restaurante",
  descripcionGiro: "Restaurante de comida peruana",
  publicoObjetivo: ["familias_jovenes"],
  giroNormativa: "restaurante",
  presupuestoArriendoMensualCLP: 1_800_000,
  superficieMinM2: 60,
  factores: {
    demanda: { peso: 0.5, justificacion: "Las familias jóvenes viven cerca.", publicos: ["familias_jovenes"], radioM: 500 },
    competencia: {
      peso: 0.2,
      justificacion: "Mejor lejos de otros restaurantes.",
      etiquetas: ["amenity=restaurant", "amenity=fast_food"],
      radioM: 400,
      sentido: "evitar",
    },
    costo: { peso: 0.2, justificacion: "El arriendo está acotado." },
    acceso_metro: { peso: 0.1, justificacion: "Llegan en Metro." },
  },
};

const sumaPesos = (p: Record<string, number>) => Object.values(p).reduce((s, x) => s + x, 0);
const conFactores = (factores: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ ...salidaValida, ...extra, factores });

describe("interpretar con LLM", () => {
  it("devuelve el perfil del LLM validado con Zod, con factores, parámetros y justificación", async () => {
    const llm = llmFalso(JSON.stringify(salidaValida));
    const r = await interpretar(TEXTO, { llm });
    expect(r.origen).toBe("llm");
    expect(PerfilSchema.parse(r.perfil)).toEqual(r.perfil);
    expect(r.perfil).toMatchObject({
      giro: "restaurante",
      publicoObjetivo: ["familias_jovenes"],
      presupuestoArriendoMensualCLP: 1_800_000,
      superficieMinM2: 60,
      pesos: pesosCon({ demanda: 0.5, competencia: 0.2, costo: 0.2, acceso_metro: 0.1 }),
      textoOriginal: TEXTO,
    });
    expect(r.perfil.factores).toEqual({
      parametros: {
        demanda: { publicos: ["familias_jovenes"], radioM: 500 },
        competencia: { etiquetas: ["amenity=restaurant", "amenity=fast_food"], radioM: 400, sentido: "evitar" },
      },
      justificacion: {
        demanda: "Las familias jóvenes viven cerca.",
        competencia: "Mejor lejos de otros restaurantes.",
        costo: "El arriendo está acotado.",
        acceso_metro: "Llegan en Metro.",
      },
      giroNormativa: "restaurante",
      origen: "llm",
    });
    expect(llm.llamadas[0].sistema).toContain(CONFIG_DEMO.comuna);
    expect(llm.llamadas[0].sistema).toContain("shop=shoes");
  });

  it("sirve para cualquier negocio: no lo cambia por restaurante", async () => {
    const zapatos = await interpretar("¿Dónde instalo mi tienda de zapatos?", {
      llm: llmFalso(
        conFactores(
          {
            atractores: { peso: 0.4, justificacion: "Pasa gente de compras.", etiquetas: ["shop=clothes", "shop=mall"], radioM: 300 },
            competencia: { peso: 0.3, justificacion: "Mejor lejos de otras zapaterías.", etiquetas: ["shop=shoes"], radioM: 500, sentido: "evitar" },
            acceso_metro: { peso: 0.3, justificacion: "Los clientes llegan en Metro." },
          },
          { giro: "tienda de zapatos", descripcionGiro: "Tienda de zapatos", giroNormativa: null },
        ),
      ),
    });
    expect(zapatos.origen).toBe("llm");
    expect(zapatos.perfil.giro).toBe("tienda_de_zapatos");
    expect(zapatos.perfil.factores.giroNormativa).toBeUndefined();
    expect(factoresElegidos(zapatos.perfil.pesos)).toEqual(["atractores", "competencia", "acceso_metro"]);
    // Sin pedido explícito manda la tabla de aglomeración (las zapaterías se agrupan) y el perfil muestra su razón.
    expect(zapatos.perfil.factores.parametros.competencia).toEqual({ etiquetas: ["shop=shoes"], radioM: 500, sentido: "agrupar" });
    expect(zapatos.perfil.factores.justificacion.competencia).not.toBe("Mejor lejos de otras zapaterías.");
  });

  it("si el usuario pide poca competencia, el sentido «evitar» de la IA se mantiene aunque la tabla diga agruparse", async () => {
    const r = await interpretar("Una tienda de zapatos sin competencia cerca", {
      llm: llmFalso(
        conFactores(
          { competencia: { peso: 1, justificacion: "Pediste estar lejos de otras zapaterías.", etiquetas: ["shop=shoes"], radioM: 500, sentido: "evitar" } },
          { giro: "tienda de zapatos", descripcionGiro: "Tienda de zapatos", giroNormativa: null },
        ),
      ),
    });
    expect(r.perfil.factores.parametros.competencia?.sentido).toBe("evitar");
    expect(r.perfil.factores.justificacion.competencia).toBe("Pediste estar lejos de otras zapaterías.");
  });

  it("descarta etiquetas inventadas, acota radios y deja fuera el factor que queda sin etiquetas", async () => {
    const r = await interpretar(TEXTO, {
      llm: llmFalso(
        conFactores({
          demanda: { peso: 0.5, justificacion: "x", publicos: ["marcianos"], radioM: 50_000 },
          atractores: { peso: 0.3, justificacion: "y", etiquetas: ["shop=unicornios"], radioM: 10 },
          competencia: { peso: 0.2, justificacion: "z", etiquetas: ["amenity=bar", "shop=inventada"], radioM: 10, sentido: "agrupar" },
          inventado: { peso: 1 },
        }),
      ),
    });
    expect(r.origen).toBe("llm");
    expect(r.perfil.factores.parametros).toEqual({
      demanda: { publicos: ["residentes"], radioM: 2000 },
      competencia: { etiquetas: ["amenity=bar"], radioM: 150, sentido: "agrupar" },
    });
    expect(r.perfil.pesos.atractores).toBe(0);
    expect(r.perfil.factores.justificacion.atractores).toBeUndefined();
    expect(sumaPesos(r.perfil.pesos)).toBeCloseTo(1, 10);
  });

  it("solo acepta un giroNormativa que sea fila de la tabla de usos", async () => {
    const r = await interpretar(TEXTO, { llm: llmFalso(JSON.stringify({ ...salidaValida, giroNormativa: "zapateria" })) });
    expect(r.perfil.factores.giroNormativa).toBeUndefined();
  });

  it("acepta JSON envuelto en cercas de markdown y normaliza pesos que no suman 1", async () => {
    const salida = conFactores({ demanda: { peso: 3 }, costo: { peso: 1 }, acceso_buses: { peso: 1 }, acceso_vehicular: { peso: 1 } });
    const r = await interpretar(TEXTO, { llm: llmFalso("```json\n" + salida + "\n```") });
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

describe("perfil genérico sin IA", () => {
  it("sin LLM: pesos iguales, competencia y atractores neutros, sin cambiar el negocio", async () => {
    const r = await interpretar("¿Dónde instalo mi tienda de zapatos?", { llm: null });
    expect(r).toMatchObject({ origen: "fallback", motivoFallback: "sin-llm" });
    expect(r.perfil.giro).toBe("negocio");
    expect(r.perfil.factores).toMatchObject({ origen: "generico", justificacion: {} });
    expect(r.perfil.factores.giroNormativa).toBeUndefined();
    expect(r.perfil.factores.parametros.competencia).toBeUndefined();
    expect(r.perfil.factores.parametros.atractores).toBeUndefined();
    // Diseño 2026-12-06: sin IA, pesos iguales entre los 7 factores de siempre; los nuevos en 0.
    const base = FACTORES_BASE.map((f) => r.perfil.pesos[f]);
    expect(Math.max(...base) - Math.min(...base)).toBeLessThanOrEqual(0.01);
    expect(FACTORES.filter((f) => !FACTORES_BASE.includes(f)).every((f) => r.perfil.pesos[f] === 0)).toBe(true);
    expect(sumaPesos(r.perfil.pesos)).toBeCloseTo(1, 10);
  });

  it("si el texto nombra una fila de la tabla de usos, la normativa la usa", async () => {
    const r = await interpretar(TEXTO, { llm: null });
    expect(r.perfil).toMatchObject({
      giro: "restaurante",
      publicoObjetivo: ["familias_jovenes"],
      presupuestoArriendoMensualCLP: 1_800_000,
      superficieMinM2: 60,
    });
    expect(r.perfil.factores.giroNormativa).toBe("restaurante");
    expect(r.perfil.factores.parametros.demanda).toEqual({ publicos: ["familias_jovenes"], radioM: 400 });
  });

  it("cae al perfil genérico si el LLM falla", async () => {
    const r = await interpretar(TEXTO, { llm: llmQueFalla(new ErrorLLM("timeout", "red")) });
    expect(r).toMatchObject({ origen: "fallback", motivoFallback: "error-llm" });
    expect(PerfilSchema.safeParse(r.perfil).success).toBe(true);
  });

  it.each([
    ["no es JSON", "lo siento, no puedo"],
    ["JSON roto", "{ giro: restaurante"],
    ["ningún factor válido", conFactores({ atractores: { peso: 1, etiquetas: ["shop=nada"] } })],
    ["peso negativo", conFactores({ demanda: { peso: -1 } })],
    ["falta un campo", JSON.stringify({ giro: "restaurante" })],
  ])("cae al perfil genérico si la salida no valida: %s", async (_caso, respuesta) => {
    const r = await interpretar(TEXTO, { llm: llmFalso(respuesta) });
    expect(r).toMatchObject({ origen: "fallback", motivoFallback: "salida-invalida" });
    expect(r.perfil.factores.origen).toBe("generico");
  });

  it("usa por defecto la comuna del demo", () => {
    expect(CONFIG_DEMO.comuna).toBe("Providencia");
    expect(interpretarSinLLM("Busco un local para mi negocio").factores.origen).toBe("generico");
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
  it("suma exactamente 1 tras redondear y deja en 0 los que no aplican", () => {
    const p = normalizarPesos(pesosCon({ demanda: 1, competencia: 1, costo: 1 }));
    expect(sumaPesos(p)).toBeCloseTo(1, 10);
    expect(p.atractores).toBe(0);
  });

  it("reparte igual si todo es 0", () => {
    const p = normalizarPesos(pesosCon({}));
    expect(sumaPesos(p)).toBeCloseTo(1, 10);
    const base = FACTORES_BASE.map((f) => p[f]);
    expect(Math.max(...base) - Math.min(...base)).toBeLessThanOrEqual(0.01);
    expect(p.oficinas).toBe(0);
  });
});
