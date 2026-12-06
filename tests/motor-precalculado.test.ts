import { describe, expect, it } from "vitest";
import { evaluarAccesoBusesGtfs, evaluarAccesoMetroGtfs, evaluarAccesoVehicular, evaluarCostoSii } from "@/lib/evaluadores";
import { interpretarSinLLM } from "@/lib/agentes/interprete";
import { claveVariante, codificar, decodificar, VARIANTES_PRECALCULADAS } from "@/lib/motor/precalculado";
import { MATRIZ_LUGAR } from "@/lib/motor/precalculado-datos";
import { evaluadores } from "@/lib/motor";
import type { Evaluador, FactorId, ResultadoEvaluador } from "@/lib/types";
import { zonasUBI } from "@/lib/zonas";

const REGENERAR = "Matriz desactualizada: corre `bun scripts/datos/precalcular-factores.ts` y sube data/precalculado/.";

const EVALUADOR: Partial<Record<FactorId, Evaluador>> = {
  costo: evaluarCostoSii,
  acceso_metro: evaluarAccesoMetroGtfs,
  acceso_buses: evaluarAccesoBusesGtfs,
  acceso_vehicular: evaluarAccesoVehicular,
};
const base = interpretarSinLLM("negocio");
const perfilDe = (clave: string) => ({ ...base, presupuestoArriendoMensualCLP: clave ? 1_000_000 : undefined });

describe("matriz precalculada zona × factor", () => {
  it("codificar y decodificar devuelven el mismo resultado (texto, unidad opcional y sinDato)", () => {
    const fuente = { nombre: "SII", detalle: "capa", fecha: "2022-01-01" };
    const resultados: ResultadoEvaluador[] = [
      { zona: "z1", dimension: "costo", puntaje: 40, evidencia: [{ dato: "Valor", valor: 12, unidad: "$/m²", fuente }, { dato: "Área", valor: "AH 1", fuente }], fuente: [fuente] },
      { zona: "z2", dimension: "costo", puntaje: 50, sinDato: true, evidencia: [{ dato: "Valor", valor: "sin dato", fuente }], fuente: [fuente] },
    ];
    const matriz = codificar({ "costo|": resultados }, 2, "2026-12-06");
    expect(matriz.fuentes).toHaveLength(1);
    expect(decodificar(matriz, "costo|", "z1")).toEqual(resultados[0]);
    expect(decodificar(matriz, "costo|", "z2")).toEqual(resultados[1]);
    expect(decodificar(matriz, "costo|", "z3")).toBeUndefined();
  });

  it("trae las 5 variantes; las zonas que falten se calculan en vivo (más lento, mismo resultado)", () => {
    const ids = zonasUBI().map((z) => z.id);
    for (const { factor, clave } of VARIANTES_PRECALCULADAS) {
      const variante = MATRIZ_LUGAR.factores[claveVariante(factor, clave)];
      expect(variante, REGENERAR).toBeDefined();
      const faltan = ids.filter((id) => !variante[id]).length;
      if (faltan > 0) console.warn(`[precalculado] ${faltan} zonas sin ${factor} en la matriz. ${REGENERAR}`);
    }
  });

  it("coincide con los evaluadores en vivo en una muestra de todas las comunas", () => {
    const todas = zonasUBI();
    const muestra = todas.filter((z, i) => i % 61 === 0 && MATRIZ_LUGAR.factores["costo|"]?.[z.id]);
    expect(muestra.length).toBeGreaterThan(100);
    for (const { factor, clave } of VARIANTES_PRECALCULADAS) {
      const enVivo = EVALUADOR[factor]!(perfilDe(clave), muestra);
      const precalculado = muestra.map((z) => decodificar(MATRIZ_LUGAR, claveVariante(factor, clave), z.id));
      expect(precalculado, `${REGENERAR} (${factor} ${clave})`).toEqual(enVivo);
    }
  }, 120_000);

  it("el registro del motor entrega lo mismo que la matriz", () => {
    const muestra = zonasUBI().filter((z, i) => i % 211 === 0 && MATRIZ_LUGAR.factores["costo|"]?.[z.id]);
    for (const { factor, clave } of VARIANTES_PRECALCULADAS) {
      const esperado = muestra.map((z) => decodificar(MATRIZ_LUGAR, claveVariante(factor, clave), z.id));
      expect(evaluadores[factor](perfilDe(clave), muestra)).toEqual(esperado);
    }
  });
});
