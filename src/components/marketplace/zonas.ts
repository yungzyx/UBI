import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { booleanPointInPolygon, centroid, point } from "@turf/turf";
import { z } from "zod";
import type { Zona } from "@/lib/types";
import { zonasMock } from "@/lib/mock";

export const RUTA_ZONAS_GEOJSON = path.join(process.cwd(), "data", "zonas.geojson");

const featureZona = z.object({
  type: z.literal("Feature"),
  id: z.union([z.string(), z.number()]).optional(),
  geometry: z.union([
    z.object({ type: z.literal("Polygon"), coordinates: z.array(z.array(z.array(z.number()))) }),
    z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(z.array(z.array(z.number())))) }),
  ]),
  properties: z
    .object({
      id: z.union([z.string(), z.number()]).optional(),
      nombre: z.string().optional(),
      zonaPRC: z.string().optional(),
      centroide: z.tuple([z.number(), z.number()]).optional(),
    })
    .loose(),
});

const coleccionZonas = z.object({ type: z.literal("FeatureCollection"), features: z.array(featureZona) });

export function parsearZonasGeojson(json: unknown): Zona[] {
  return coleccionZonas.parse(json).features.flatMap((f) => {
    const id = f.properties.id ?? f.id;
    if (id === undefined) return [];
    const geometria = f.geometry as Zona["geometria"];
    const [lng, lat] = f.properties.centroide ?? centroid(geometria).geometry.coordinates;
    return [{ id: String(id), nombre: f.properties.nombre, zonaPRC: f.properties.zonaPRC, geometria, centroide: [lng, lat] }];
  });
}

export function hayZonasReales(): boolean {
  return existsSync(RUTA_ZONAS_GEOJSON);
}

export function cargarZonas(): Zona[] {
  if (hayZonasReales()) return parsearZonasGeojson(JSON.parse(readFileSync(RUTA_ZONAS_GEOJSON, "utf8")));
  return zonasMock;
}

export function asignarZona(coordenadas: [number, number], zonas: Zona[]): Zona | undefined {
  const p = point(coordenadas);
  return zonas.find((zona) => booleanPointInPolygon(p, zona.geometria));
}
