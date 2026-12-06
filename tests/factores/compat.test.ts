import { describe, expect, it } from "vitest";
import { completarVectores } from "@/lib/compat-factores";
import { CASOS_DEMO } from "@/lib/agentes/plan-b";
import { resultadoAnalisisMock } from "@/lib/mock";
import { FACTORES_BASE } from "@/lib/factores";
import type { ResultadoAnalisis } from "@/lib/types";
import { ResultadoAnalisisSchema } from "../agentes/esquema-resultado";

describe("resultados guardados con los 7 factores de antes", () => {
  it("completarVectores agrega los factores nuevos en 0 sin tocar los 7 de siempre", () => {
    const viejo = structuredClone(CASOS_DEMO[0].resultado) as unknown as { perfil: { pesos: Record<string, number> }; top: { puntajes: Record<string, number> }[] };
    for (const k of Object.keys(viejo.perfil.pesos)) if (!FACTORES_BASE.includes(k as never)) delete viejo.perfil.pesos[k];
    for (const z of viejo.top) for (const k of Object.keys(z.puntajes)) if (!FACTORES_BASE.includes(k as never)) delete z.puntajes[k];
    const nuevo = completarVectores(viejo as unknown as ResultadoAnalisis);
    expect(nuevo.perfil.pesos.oficinas).toBe(0);
    expect(nuevo.top[0].puntajes.nivel_barrio).toBe(0);
    for (const f of FACTORES_BASE) expect(nuevo.perfil.pesos[f]).toBe(viejo.perfil.pesos[f]);
  });

  it("los casos del plan B cargados cumplen el esquema estricto de 36 factores", () => {
    for (const caso of CASOS_DEMO) ResultadoAnalisisSchema.parse(caso.resultado);
  });

  it("el resultado de ejemplo (data/mock) también", () => {
    ResultadoAnalisisSchema.parse(resultadoAnalisisMock);
  });
});
