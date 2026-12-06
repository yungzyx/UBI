import { booleanPointInPolygon, pointOnFeature } from "@turf/turf";
import { COMUNAS_UBI, comunaDeZona } from "@/lib/comunas";
import type { Zona } from "@/lib/types";
import type { AvisoFuente } from "./avisosGeojson";

// Locales de ejemplo para las zonas sin avisos publicados. Son ficticios y se marcan así en pantalla
// (AGENTS.md §0, regla 3). Se generan de forma determinista desde el id de la zona: la misma zona da
// siempre el mismo local, así la reserva y los trámites lo encuentran por su id sin guardarlo.

export const PREFIJO_EJEMPLO = "ejemplo-";

/** Arriendo por m² si la comuna no tiene avisos reales con precio y superficie. */
const PRECIO_M2_RESPALDO_CLP = 25_000;

function hash(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mediana(valores: number[]): number | undefined {
  if (valores.length === 0) return undefined;
  const v = [...valores].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Mediana del arriendo por m² de los avisos reales (no de ejemplo) de cada comuna. */
export function preciosM2PorComuna(avisos: AvisoFuente[], zonas: Zona[], asignar: (c: [number, number], z: Zona[]) => Zona | undefined) {
  const porComuna = new Map<string, number[]>();
  for (const a of avisos) {
    if (a.datoDeEjemplo) continue;
    const zona = asignar(a.coordenadas, zonas);
    if (!zona) continue;
    const comuna = comunaDeZona(zona.id);
    porComuna.set(comuna, [...(porComuna.get(comuna) ?? []), a.precioArriendoMensualCLP / a.superficieM2]);
  }
  return new Map([...porComuna].map(([c, v]) => [c, mediana(v) ?? PRECIO_M2_RESPALDO_CLP]));
}

function puntoDentro(zona: Zona): [number, number] {
  if (booleanPointInPolygon(zona.centroide, zona.geometria)) return zona.centroide;
  const [lng, lat] = pointOnFeature(zona.geometria).geometry.coordinates;
  return [lng, lat];
}

/** El local de ejemplo de una zona. `precioM2` es el arriendo por m² de referencia de su comuna. */
export function avisoEjemplo(zona: Zona, precioM2: number = PRECIO_M2_RESPALDO_CLP): AvisoFuente {
  const h = hash(zona.id);
  const superficieM2 = 40 + 5 * (h % 23); // 40 a 150 m²
  const factor = 0.85 + ((h >>> 8) % 31) / 100; // 0,85 a 1,15 de la referencia
  const precio = Math.max(100_000, Math.round((superficieM2 * precioM2 * factor) / 10_000) * 10_000);
  const comuna = COMUNAS_UBI[comunaDeZona(zona.id)].nombre;
  return {
    id: `${PREFIJO_EJEMPLO}${zona.id}`,
    direccion: `Local de ejemplo en ${zona.nombre ?? `la zona ${zona.id}`}, ${comuna}`,
    coordenadas: puntoDentro(zona),
    superficieM2,
    precioArriendoMensualCLP: precio,
    usoActual: "Local comercial en primer piso",
    fotos: [],
    contacto: "contacto@ejemplo.cl",
    datoDeEjemplo: true,
    ...(zona.zonaPRC ? { zonaPRC: zona.zonaPRC } : {}),
  };
}

/** Id de la zona de un local de ejemplo, o undefined si el id no es de uno. */
export function zonaDeAvisoEjemplo(id: string): string | undefined {
  return id.startsWith(PREFIJO_EJEMPLO) ? id.slice(PREFIJO_EJEMPLO.length) : undefined;
}
