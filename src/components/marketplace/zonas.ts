import { booleanPointInPolygon, point } from "@turf/turf";
import type { Zona } from "@/lib/types";
import { zonasMock } from "@/lib/mock";

export function cargarZonas(): Zona[] {
  return zonasMock;
}

export function asignarZona(coordenadas: [number, number], zonas: Zona[]): Zona | undefined {
  const p = point(coordenadas);
  return zonas.find((zona) => booleanPointInPolygon(p, zona.geometria));
}
