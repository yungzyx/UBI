import type { Fuente, ResultadoNormativa } from "../types";
import type { TablaUsos } from "./esquema";

/**
 * Puntaje de la dimensión normativa (0-100).
 * - permitido: 100.
 * - prohibido: 0 (además la zona se descarta, permitido === false).
 * - ambiguo: 50, punto medio neutro. La zona no se descarta ni se premia:
 *   compite solo con las demás dimensiones y la explicación deriva a la DOM.
 */
export const PUNTAJE_NORMATIVA = { permitido: 100, prohibido: 0, ambiguo: 50 } as const;

export const DERIVAR_DOM = "Consultar a la Dirección de Obras Municipales (DOM).";

export interface Dictamen {
  permitido: ResultadoNormativa["permitido"];
  razon: string;
  articulo?: string;
  zonaPRC?: string;
  fuente: Fuente;
}

export function puntajeNormativa(permitido: Dictamen["permitido"]): number {
  if (permitido === true) return PUNTAJE_NORMATIVA.permitido;
  if (permitido === false) return PUNTAJE_NORMATIVA.prohibido;
  return PUNTAJE_NORMATIVA.ambiguo;
}

export function nombreGiro(tabla: TablaUsos, giro: string): string {
  return tabla.giros.find((g) => g.codigo === giro)?.nombre ?? giro;
}

function conMarcaEjemplo(tabla: TablaUsos, razon: string): string {
  return tabla.datoDeEjemplo ? `${razon} (dato de ejemplo)` : razon;
}

export function consultarRegla(tabla: TablaUsos, zonaPRC: string | undefined, giro: string): Dictamen {
  const ambiguo = (razon: string, fuente: Fuente = tabla.fuente): Dictamen => ({
    permitido: "ambiguo",
    razon: conMarcaEjemplo(tabla, `${razon} ${DERIVAR_DOM}`),
    zonaPRC,
    fuente,
  });
  const codigo = zonaPRC?.trim();
  if (!codigo) return ambiguo("La zona no tiene una zona del PRC asignada, así que no se puede verificar el uso de suelo.");
  const zona = tabla.zonas.find((z) => z.codigo === codigo);
  if (!zona) return ambiguo(`La zona PRC ${codigo} no figura en la tabla de usos del PRC de ${tabla.comuna}.`);
  const fuenteZona = zona.fuente ?? tabla.fuente;
  const regla = zona.usos.find((u) => u.giro === giro);
  if (!regla) return ambiguo(`La tabla de usos no tiene una regla para ${nombreGiro(tabla, giro)} en la zona PRC ${codigo}.`, fuenteZona);
  const fuente: Fuente = regla.articulo ? { ...fuenteZona, detalle: regla.articulo } : fuenteZona;
  const razon = regla.permitido === "ambiguo" && !regla.razon.includes("DOM") ? `${regla.razon} ${DERIVAR_DOM}` : regla.razon;
  return {
    permitido: regla.permitido,
    razon: conMarcaEjemplo(tabla, razon),
    ...(regla.articulo ? { articulo: regla.articulo } : {}),
    zonaPRC: codigo,
    fuente,
  };
}
