import type { FeatureCollection, LineString, MultiPolygon, Point } from "geojson";
import type { Fuente } from "../types";
import meta from "../../../data/osm/meta.json";
import limite from "../../../data/osm/limite.json";
import gastronomia from "../../../data/osm/gastronomia.json";
import metro from "../../../data/osm/metro.json";
import paraderos from "../../../data/osm/paraderos.json";
import viasPrincipales from "../../../data/osm/vias-principales.json";

export interface PropiedadesGastronomia {
  osm: string;
  amenity: string;
  nombre?: string;
}

export interface PropiedadesMetro {
  osm: string;
  tipo: "entrada" | "estacion";
  nombre?: string;
  red?: string;
}

export interface PropiedadesParadero {
  osm: string;
  nombre?: string;
  ref?: string;
}

export interface PropiedadesVia {
  osm: string;
  highway: string;
  nombre?: string;
}

/** Capas OSM precargadas por scripts/datos/osm.ts (Providencia + 500 m). Todo GeoJSON en [lng, lat]. */
export interface DatosOsm {
  fuente: Fuente;
  limite: FeatureCollection<MultiPolygon>;
  gastronomia: FeatureCollection<Point, PropiedadesGastronomia>;
  metro: FeatureCollection<Point, PropiedadesMetro>;
  paraderos: FeatureCollection<Point, PropiedadesParadero>;
  viasPrincipales: FeatureCollection<LineString, PropiedadesVia>;
}

export const datosOsm: DatosOsm = {
  fuente: meta.fuente,
  limite: limite as FeatureCollection<MultiPolygon>,
  gastronomia: gastronomia as FeatureCollection<Point, PropiedadesGastronomia>,
  metro: metro as FeatureCollection<Point, PropiedadesMetro>,
  paraderos: paraderos as FeatureCollection<Point, PropiedadesParadero>,
  viasPrincipales: viasPrincipales as FeatureCollection<LineString, PropiedadesVia>,
};
