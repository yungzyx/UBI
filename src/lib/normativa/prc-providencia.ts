import * as turf from "@turf/turf";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import usosJson from "../../../data/normativa/providencia/usos.json";
import zonasJson from "../../../data/normativa/providencia/zonas.json";
import type { Fuente } from "@/lib/types";
import { giroPorId } from "./giros";

/**
 * Tabla de usos del PRC de Providencia (cuadros 32 a 38 de la Ordenanza Local) y capa de zonas del MINVU.
 * - permitido: la actividad está en la columna PERMITIDAS del cuadro de la zona.
 * - prohibido: está en PROHIBIDAS. La zona se descarta.
 * - condicionado: permitida solo bajo una condición del cuadro (patente de alcohol, complemento de hotel, etc.).
 * - sin_tabla: la zona no tiene cuadro de actividades (parques, ZEMoI, ZIM, ZE…): derivar a la DOM.
 * - sin_dato: el giro no está en la tabla de Providencia.
 */
export type EstadoUso = "permitido" | "prohibido" | "condicionado" | "sin_tabla" | "sin_dato";

export interface ResultadoUso {
  estado: EstadoUso;
  giro: string;
  zona: string;
  razon: string; // frase lista para mostrar, con la cita
  actividad?: string; // texto de la actividad tal como aparece en la ordenanza
  uso?: string; // tipo o clase de uso según la ordenanza (Comercio, Actividades productivas…)
  condicion?: string;
  asimilacion?: "literal" | "interpretacion";
  nota?: string;
  articulo?: string; // "Art. 6.2.12, cuadro 32"
  fuente: Fuente;
}

interface ZonaUsos {
  nombre: string;
  articulo: string;
  cuadro: string;
  permitidas: string[];
  condicionadas: Record<string, string>;
  prohibidas: string[];
}

export const usosProvidencia = usosJson as {
  fuente: Fuente;
  notas: string[];
  actividades: Record<string, { uso: string; texto: string }>;
  giros: Record<string, { actividad: string; asimilacion: "literal" | "interpretacion"; nota?: string }>;
  zonas: Record<string, ZonaUsos>;
  zonasSinTabla: Record<string, string>;
};

export interface PropiedadesZonaPrc {
  zona: string;
  nombre: string;
}

export const zonasPrcProvidencia = zonasJson as unknown as FeatureCollection<
  Polygon | MultiPolygon,
  PropiedadesZonaPrc
> & { fuente: Fuente; conteo: Record<string, number> };

const PARQUES_Y_PLAZAS = new Set(["PqC", "PqI", "PqI(p)", "PqM", "Pqac", "PzC", "PzV", "Pzt"]);

function fuenteZona(z: ZonaUsos): Fuente {
  return { ...usosProvidencia.fuente, detalle: `Ordenanza Local PRC Providencia, art. ${z.articulo}, cuadro ${z.cuadro}` };
}

/** Estado de un giro del catálogo en una zona del PRC (código tal como viene en la capa del MINVU). */
export function evaluarUso(giroId: string, zona: string): ResultadoUso {
  const nombreGiro = giroPorId(giroId)?.nombre ?? giroId;
  const z = usosProvidencia.zonas[zona];
  if (!z) {
    const explicacion =
      usosProvidencia.zonasSinTabla[zona] ??
      (PARQUES_Y_PLAZAS.has(zona) ? usosProvidencia.zonasSinTabla.parques_y_plazas : undefined) ??
      "Zona sin cuadro de actividades en la tabla.";
    return {
      estado: "sin_tabla",
      giro: giroId,
      zona,
      razon: `La zona ${zona} no tiene cuadro de actividades específicas en la Ordenanza Local (${explicacion}). Consultar a la DOM de Providencia.`,
      fuente: usosProvidencia.fuente,
    };
  }

  const fuente = fuenteZona(z);
  const articulo = `Art. ${z.articulo}, cuadro ${z.cuadro}`;
  const g = usosProvidencia.giros[giroId];
  if (!g) {
    return {
      estado: "sin_dato",
      giro: giroId,
      zona,
      razon: `«${nombreGiro}» no está en la tabla de usos de Providencia; revisar el ${articulo.toLowerCase()} o consultar a la DOM.`,
      articulo,
      fuente,
    };
  }

  const act = usosProvidencia.actividades[g.actividad];
  const base = {
    giro: giroId,
    zona,
    actividad: act.texto,
    uso: act.uso,
    asimilacion: g.asimilacion,
    nota: g.nota,
    articulo,
    fuente,
  };
  const enZona = `la zona ${zona} (${z.nombre})`;

  if (g.actividad in z.condicionadas) {
    const condicion = z.condicionadas[g.actividad];
    return {
      ...base,
      estado: "condicionado",
      condicion,
      razon: `En ${enZona}, «${act.texto}» está permitido con condiciones: ${condicion} (${articulo}).`,
    };
  }
  if (z.permitidas.includes(g.actividad)) {
    return { ...base, estado: "permitido", razon: `En ${enZona}, «${act.texto}» está permitido (${articulo}).` };
  }
  if (z.prohibidas.includes(g.actividad)) {
    return { ...base, estado: "prohibido", razon: `En ${enZona}, «${act.texto}» está prohibido (${articulo}).` };
  }
  return {
    ...base,
    estado: "sin_dato",
    razon: `El cuadro de ${enZona} no menciona «${act.texto}»; consultar a la DOM (${articulo}).`,
  };
}

/** Traducción al contrato de ResultadoNormativa: true, false o "ambiguo" (derivar a la DOM). */
export function permitidoContrato(estado: EstadoUso): true | false | "ambiguo" {
  if (estado === "permitido") return true;
  if (estado === "prohibido") return false;
  return "ambiguo";
}

/** Zona del PRC que contiene el punto [lng, lat], o undefined si cae fuera de la capa. */
export function zonaPrcEnPunto(punto: [number, number]): PropiedadesZonaPrc | undefined {
  const p = turf.point(punto);
  for (const f of zonasPrcProvidencia.features as Feature<Polygon | MultiPolygon, PropiedadesZonaPrc>[]) {
    if (turf.booleanPointInPolygon(p, f)) return f.properties;
  }
  return undefined;
}

/** Estado del giro en el punto [lng, lat]: cruza la capa de zonas con la tabla de usos. */
export function evaluarUsoEnPunto(giroId: string, punto: [number, number]): ResultadoUso {
  const zona = zonaPrcEnPunto(punto);
  if (!zona) {
    return {
      estado: "sin_tabla",
      giro: giroId,
      zona: "",
      razon: "El punto no cae en ninguna zona de la capa del PRC de Providencia.",
      fuente: zonasPrcProvidencia.fuente,
    };
  }
  return evaluarUso(giroId, zona.zona);
}
