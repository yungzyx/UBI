import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { COMUNAS_UBI, LISTA_COMUNAS, type ComunaUBI } from "@/lib/comunas";
import type { Zona } from "@/lib/types";

export { COMUNAS_UBI, COMUNA_POR_DEFECTO, comunaDeZona, type ComunaUBI } from "@/lib/comunas";

type PropiedadesZona = Omit<Zona, "geometria">;

const cache = new Map<ComunaUBI, Zona[]>();

/**
 * Zonas de análisis de una comuna (data/zonas.geojson para Providencia, generado por
 * scripts/datos/construir.ts; data/zonas-<comuna>.geojson para las demás, por
 * scripts/datos/zonas-comuna.ts): manzanas del Censo 2024 partidas por zona de uso del PRC.
 * Se leen una vez por proceso y solo se conservan los campos de `Zona`.
 */
export function zonasDeComuna(comuna: ComunaUBI): Zona[] {
  let zonas = cache.get(comuna);
  if (!zonas) {
    const ruta = join(process.cwd(), "data", COMUNAS_UBI[comuna].archivoZonas);
    const fc = JSON.parse(readFileSync(ruta, "utf8")) as { features: Feature<Polygon | MultiPolygon, PropiedadesZona>[] };
    zonas = fc.features.map(({ properties: p, geometry }) => ({
      id: p.id,
      ...(p.nombre ? { nombre: p.nombre } : {}),
      geometria: geometry,
      centroide: p.centroide,
      ...(p.zonaPRC ? { zonaPRC: p.zonaPRC } : {}),
    }));
    cache.set(comuna, zonas);
  }
  return zonas;
}

/** Las 1.523 zonas de análisis de Providencia. */
export function zonasProvidencia(): Zona[] {
  return zonasDeComuna("providencia");
}

/** Zonas de todas las comunas cargadas (el motor las acota por ubicación o comuna). */
export function zonasUBI(): Zona[] {
  return LISTA_COMUNAS.flatMap(zonasDeComuna);
}

