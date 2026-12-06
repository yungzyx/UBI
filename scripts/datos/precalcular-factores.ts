// Genera data/precalculado/factores-lugar.json: la matriz zona × factor de los factores que miden el
// lugar (Costo, Metro, Buses y Auto), con los mismos evaluadores del motor. Correrlo cada vez que cambien
// las zonas o los datos de esos factores; tests/motor/precalculado.test.ts avisa si quedó desactualizada.
//   bun scripts/datos/precalcular-factores.ts
import { writeFileSync } from "node:fs";
import { evaluarAccesoBusesGtfs, evaluarAccesoMetroGtfs, evaluarAccesoVehicular, evaluarCostoSii } from "@/lib/evaluadores";
import { interpretarSinLLM } from "@/lib/agentes/interprete";
import { claveVariante, codificar, VARIANTES_PRECALCULADAS } from "@/lib/motor/precalculado";
import type { Evaluador, FactorId } from "@/lib/types";
import { COMUNAS_PREDETERMINADAS, comunaDeZona } from "@/lib/comunas";
import { zonasUBI } from "@/lib/zonas";

const EVALUADOR: Partial<Record<FactorId, Evaluador>> = {
  costo: evaluarCostoSii,
  acceso_metro: evaluarAccesoMetroGtfs,
  acceso_buses: evaluarAccesoBusesGtfs,
  acceso_vehicular: evaluarAccesoVehicular,
};

// Solo las comunas que se analizan por defecto: las demás se calculan en vivo al nombrarlas (una matriz de las 34 pesaba 30 MB).
const zonas = zonasUBI().filter((z) => COMUNAS_PREDETERMINADAS.includes(comunaDeZona(z.id)));
const base = interpretarSinLLM("negocio");
const perfiles: Record<string, typeof base> = {
  "": { ...base, presupuestoArriendoMensualCLP: undefined },
  "con-presupuesto": { ...base, presupuestoArriendoMensualCLP: 1_000_000 },
};
const resultados: Record<string, ReturnType<Evaluador>> = {};
for (const { factor, clave } of VARIANTES_PRECALCULADAS) {
  const inicio = performance.now();
  resultados[claveVariante(factor, clave)] = EVALUADOR[factor]!(perfiles[clave], zonas);
  console.log(`${factor}${clave ? ` (${clave})` : ""}: ${zonas.length} zonas en ${Math.round(performance.now() - inicio)} ms`);
}
const salida = "data/precalculado/factores-lugar.json";
const json = JSON.stringify(codificar(resultados, zonas.length, new Date().toISOString()));
writeFileSync(salida, json);
console.log(`${salida}: ${(json.length / 1e6).toFixed(1)} MB`);
