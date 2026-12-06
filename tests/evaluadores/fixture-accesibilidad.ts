import { factoresDePrueba, pesosCon } from "../helpers/perfil";
import type { FeatureCollection, LineString, Point } from "geojson";
import type { Fuente, Perfil, Zona } from "@/lib/types";
import type { PropiedadesMetro, PropiedadesParadero, PropiedadesVia } from "@/lib/evaluadores/osm-datos";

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

export const perfil: Perfil = {
  giro: "restaurante",
  descripcionGiro: "Restaurante",
  publicoObjetivo: [],
  pesos: pesosCon({ demanda: 0.25, competencia: 0.25, costo: 0.25, acceso_metro: 0.25 }),
  factores: factoresDePrueba(),
  textoOriginal: "fixture",
};

export const fuenteFixture: Fuente = { nombre: "OpenStreetMap vía Overpass API", detalle: "fixture", fecha: "2026-12-05T00:00:00Z" };

const punto = <P>(coordinates: [number, number], properties: P) => ({
  type: "Feature" as const,
  properties,
  geometry: { type: "Point" as const, coordinates },
});

/**
 * Zona A (CENTRO): acceso de Metro a 200 m (estación «Centro» a 260 m), 7 paraderos a ≤ 300 m y uno a 350 m,
 * vía principal «Av. Fixture» a 100 m al norte.
 * Zona B (750 m al sur): Metro a 950 m → 28 puntos de Metro; 3 paraderos; la vía queda a 850 m.
 * Zona C (5 km al oeste): nada cerca.
 */
export const ZONA_A = zona("A", CENTRO);
export const ZONA_B = zona("B", desplazar(CENTRO, 0, -750));
export const ZONA_C = zona("C", desplazar(CENTRO, -5000, 0));

export const metroFixture: FeatureCollection<Point, PropiedadesMetro> = {
  type: "FeatureCollection",
  features: [
    punto(desplazar(CENTRO, 0, 200), { osm: "node/1", tipo: "entrada", nombre: "Salida norte" }),
    punto(desplazar(CENTRO, 0, 260), { osm: "node/2", tipo: "estacion", nombre: "Centro" }),
    punto(desplazar(CENTRO, 3000, 3000), { osm: "node/3", tipo: "estacion", nombre: "Lejana" }),
  ],
};

export const paraderosFixture: FeatureCollection<Point, PropiedadesParadero> = {
  type: "FeatureCollection",
  features: [
    ...[50, 100, 150, 200, 250, 280, 299].map((m, i) => punto(desplazar(CENTRO, m, 0), { osm: `node/1${i}` })),
    punto(desplazar(CENTRO, -350, 0), { osm: "node/20" }),
    ...[0, 100, 200].map((m, i) => punto(desplazar(ZONA_B.centroide, -m, -50), { osm: `node/3${i}` })),
  ],
};

export const viasFixture: FeatureCollection<LineString, PropiedadesVia> = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { osm: "way/1", highway: "primary", nombre: "Av. Fixture" },
      geometry: { type: "LineString", coordinates: [desplazar(CENTRO, -1000, 100), desplazar(CENTRO, 1000, 100)] },
    },
  ],
};

export const datosFixture = { fuente: fuenteFixture, metro: metroFixture, paraderos: paraderosFixture, viasPrincipales: viasFixture };
