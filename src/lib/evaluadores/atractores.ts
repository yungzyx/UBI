import type { Evaluador } from "../types";
import { crearEvaluadorConteo } from "./competencia";
import { datosNegocios, type DatosNegocios } from "./osm-datos";

/**
 * Evaluador de Atractores (factor "atractores"): lugares que le traen clientes al negocio
 * (oficinas, universidades, hospitales, vida nocturna…), según `perfil.factores.parametros.atractores`.
 * Más atractores cerca, más puntaje (percentil entre las zonas analizadas).
 */
export function crearEvaluadorAtractores(datos: DatosNegocios) {
  return crearEvaluadorConteo(datos, {
    dimension: "atractores",
    nombre: "Atractores",
    leer: (perfil) => {
      const p = perfil.factores?.parametros.atractores;
      return p ? { ...p, sentido: "atraer" } : undefined;
    },
  });
}

/** Evaluador de Atractores con data/osm/negocios.json. */
export const evaluarAtractores: Evaluador = crearEvaluadorAtractores(datosNegocios);
