import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import type { Zona } from "@/lib/types";

type PropiedadesZona = Omit<Zona, "geometria">;

let cache: Zona[] | undefined;

/**
 * Las 1.523 zonas de análisis de Providencia (data/zonas.geojson, generado por
 * scripts/datos/construir.ts): manzanas del Censo 2024 partidas por zona de uso del PRC.
 * Se leen una vez por proceso y solo se conservan los campos de `Zona`.
 */
export function zonasProvidencia(): Zona[] {
  if (!cache) {
    const ruta = join(process.cwd(), "data", "zonas.geojson");
    const fc = JSON.parse(readFileSync(ruta, "utf8")) as { features: Feature<Polygon | MultiPolygon, PropiedadesZona>[] };
    cache = fc.features.map(({ properties: p, geometry }) => ({
      id: p.id,
      ...(p.nombre ? { nombre: p.nombre } : {}),
      geometria: geometry,
      centroide: p.centroide,
      ...(p.zonaPRC ? { zonaPRC: p.zonaPRC } : {}),
    }));
  }
  return cache;
}
