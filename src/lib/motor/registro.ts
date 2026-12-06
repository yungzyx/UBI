import type {
  Evaluador,
  FactorId,
  Perfil,
  ResultadoEvaluador,
  ResultadoNormativa,
  Zona,
} from "@/lib/types";
import {
  evaluarAccesoBusesGtfs,
  evaluarAccesoMetroGtfs,
  evaluarAccesoVehicular,
  evaluarAtractores,
  evaluarCompetenciaOsm,
  evaluarCostoSii,
  evaluarDemandaCenso,
} from "@/lib/evaluadores";
import { publicosDelPerfil, radioDelPerfil } from "@/lib/evaluadores/demanda-censo";
import { evaluadoresEntorno } from "@/lib/evaluadores/factores-entorno";
import { evaluadoresExtra } from "@/lib/evaluadores/factores-extra";
import { evaluadoresLugares } from "@/lib/evaluadores/factores-lugares";
import { FACTORES } from "@/lib/factores";
import { desdeMatriz } from "./precalculado-datos";
import { evaluarNormativa } from "@/lib/normativa";

/**
 * Evaluador de la normativa: es un `Evaluador`, pero promete `ResultadoNormativa`
 * (permitido, razon, articulo), que el motor usa como filtro duro.
 */
export type EvaluadorNormativa = (perfil: Perfil, zonas: Zona[]) => ResultadoNormativa[];

function sinClave(): string {
  return "";
}

export type RegistroEvaluadores = Record<FactorId, Evaluador> & {
  normativa: EvaluadorNormativa;
};

/**
 * Registro de evaluadores del motor, todos reales: normativa (src/lib/normativa/) y un evaluador
 * por factor del catálogo (src/lib/evaluadores/). Demanda (Censo 2024 por manzana), competencia (OSM
 * con efecto de aglomeración), metro y buses (GTFS DTPM con frecuencias) y costo (valor de suelo SII)
 * son los de UBIA-9; atractores y acceso vehicular, los de OSM.
 */
export const evaluadores: RegistroEvaluadores = {
  normativa: evaluarNormativa,
  demanda: memoPorZona(evaluarDemandaCenso, (p) => `${publicosDelPerfil(p).join(",")}|${radioDelPerfil(p)}`),
  atractores: evaluarAtractores,
  competencia: evaluarCompetenciaOsm,
  costo: memoPorZona(evaluarCostoSii, (p) => (p.presupuestoArriendoMensualCLP ? "con-presupuesto" : ""), desdeMatriz("costo")),
  acceso_metro: memoPorZona(evaluarAccesoMetroGtfs, sinClave, desdeMatriz("acceso_metro")),
  acceso_buses: memoPorZona(evaluarAccesoBusesGtfs, sinClave, desdeMatriz("acceso_buses")),
  acceso_vehicular: memoPorZona(evaluarAccesoVehicular, sinClave, desdeMatriz("acceso_vehicular")),
  // Diseño 2026-12-06 (29 factores nuevos): lugares cercanos, calle y barrio, y datos extra de OSM.
  ...evaluadoresLugares,
  ...evaluadoresEntorno,
  ...evaluadoresExtra,
};

/**
 * Guarda el resultado de un factor que solo depende de la zona y de `clave(perfil)`, para no recalcularlo
 * en cada búsqueda: Costo, Metro y Buses miden el lugar, no el negocio; Demanda depende además de los
 * públicos y el radio. La caché va por objeto de zona
 * (las zonas de `zonasUBI` se cargan una vez), así que una zona distinta con el mismo id no la reutiliza.
 * Los resultados se congelan: nadie aguas abajo puede modificarlos. Con `precalculado`, una zona que no
 * está en la caché se busca primero en la matriz precalculada (`precalculado.ts`) y solo si no está ahí
 * se calcula con el evaluador.
 */
export function memoPorZona(
  evaluador: Evaluador,
  clave: (perfil: Perfil) => string = sinClave,
  precalculado?: (clave: string, zona: string) => ResultadoEvaluador | undefined,
): Evaluador {
  const cache = new WeakMap<Zona, Map<string, ResultadoEvaluador>>();
  return (perfil, zonas) => {
    const k = clave(perfil);
    const guardar = (z: Zona, r: ResultadoEvaluador) => {
      let deZona = cache.get(z);
      if (!deZona) cache.set(z, (deZona = new Map()));
      deZona.set(k, congelar(r));
    };
    const faltan = zonas.filter((z) => {
      if (cache.get(z)?.has(k)) return false;
      const r = precalculado?.(k, z.id);
      if (r) guardar(z, r);
      return !r;
    });
    if (faltan.length > 0) {
      const porId = new Map(evaluador(perfil, faltan).map((r) => [r.zona, r]));
      for (const z of faltan) {
        const r = porId.get(z.id);
        if (r) guardar(z, r);
      }
    }
    return zonas.flatMap((z) => cache.get(z)?.get(k) ?? []);
  };
}

function congelar<T>(valor: T): T {
  if (valor && typeof valor === "object" && !Object.isFrozen(valor)) {
    Object.freeze(valor);
    for (const v of Object.values(valor)) congelar(v);
  }
  return valor;
}

/**
 * Corre la normativa y los evaluadores de los factores que aplican al perfil (peso > 0) y entrega
 * los resultados listos para `calcularRanking`, en orden fijo (normativa primero, luego `FACTORES`).
 *
 * Si un factor lanza un error, el análisis sigue sin él (el motor reparte su peso entre los
 * presentes) y el error queda en el log. Si falla Normativa, el error se propaga: sin normativa no
 * se puede recomendar ninguna zona, y /api/analizar pasa al plan B.
 */
export function evaluarZonas(
  perfil: Perfil,
  zonas: Zona[],
  registro: RegistroEvaluadores = evaluadores,
): ResultadoEvaluador[] {
  const normativa: ResultadoEvaluador[] = registro.normativa(perfil, zonas);
  return normativa.concat(
    FACTORES.filter((factor) => (perfil.pesos[factor] ?? 0) > 0).flatMap((factor) => {
      try {
        return registro[factor](perfil, zonas);
      } catch (error) {
        console.error(`[motor] el factor ${factor} falló; se analiza sin él`, error);
        return [];
      }
    }),
  );
}
