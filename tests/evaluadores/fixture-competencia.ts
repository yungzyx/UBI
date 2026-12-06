import { factoresDePrueba, pesosCon } from "../helpers/perfil";
import type { Feature, FeatureCollection, Point } from "geojson";
import type { Fuente, Perfil, Zona } from "@/lib/types";
import type { ConteoNegocios } from "@/lib/evaluadores/competencia";
import type { PropiedadesNegocio } from "@/lib/evaluadores/osm-datos";

export const CENTRO: [number, number] = [-70.61, -33.43];
const M_LAT = 1 / 111_320;
const M_LNG = 1 / (111_320 * Math.cos((CENTRO[1] * Math.PI) / 180));

/** Punto a `este` y `norte` metros de `origen`. */
export function desplazar(origen: [number, number], este: number, norte: number): [number, number] {
  return [origen[0] + este * M_LNG, origen[1] + norte * M_LAT];
}

export function zona(id: string, centroide: [number, number]): Zona {
  const [x, y] = centroide;
  const d = 0.001;
  return {
    id,
    centroide,
    geometria: { type: "Polygon", coordinates: [[[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d], [x - d, y - d]]] },
  };
}

/** Perfil con los parámetros de competencia y atractores que elegiría el análisis del negocio. */
export function perfil(
  competencia?: ConteoNegocios & { sentido: "evitar" | "agrupar" },
  atractores?: Omit<ConteoNegocios, "sentido">,
  giro = "restaurante",
): Perfil {
  const factores = factoresDePrueba(giro);
  factores.parametros = { ...(competencia ? { competencia } : {}), ...(atractores ? { atractores } : {}) };
  return {
    giro,
    descripcionGiro: giro,
    publicoObjetivo: [],
    pesos: pesosCon({ demanda: 0.25, competencia: 0.25, costo: 0.25, acceso_metro: 0.25 }),
    factores,
    textoOriginal: "fixture",
  };
}

export const fuenteFixture: Fuente = { nombre: "OpenStreetMap vía Overpass API", detalle: "fixture", fecha: "2026-12-05T00:00:00Z" };

let n = 0;
export function local(coordenadas: [number, number], amenity: string): Feature<Point, PropiedadesNegocio> {
  return {
    type: "Feature" as const,
    properties: { osm: `node/${++n}`, etiqueta: `amenity=${amenity}` },
    geometry: { type: "Point" as const, coordinates: coordenadas },
  };
}

/**
 * Zona A (CENTRO): 3 restaurantes a 100, 250 y 390 m, 1 café a 50 m y 1 restaurante a 450 m (fuera del radio de 400).
 * Zona B (2 km al este): 1 bar a 100 m.
 * Zona C (2 km al norte): nada.
 */
export const ZONA_A = zona("A", CENTRO);
export const ZONA_B = zona("B", desplazar(CENTRO, 2000, 0));
export const ZONA_C = zona("C", desplazar(CENTRO, 0, 2000));

export const negociosFixture: FeatureCollection<Point, PropiedadesNegocio> = {
  type: "FeatureCollection",
  features: [
    local(desplazar(CENTRO, 100, 0), "restaurant"),
    local(desplazar(CENTRO, 0, -250), "restaurant"),
    local(desplazar(CENTRO, -390, 0), "restaurant"),
    local(desplazar(CENTRO, 0, 50), "cafe"),
    local(desplazar(CENTRO, 450, 0), "restaurant"),
    local(desplazar(ZONA_B.centroide, 0, 100), "bar"),
  ],
};
