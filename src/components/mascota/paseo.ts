/**
 * Ubi camina sobre el mapa hasta las zonas del top. Aquí va la parte pura (sin navegador):
 * de qué zonas se trata, cómo avanza un paso y dónde puede pararse.
 */
import type { ResultadoAnalisis } from "@/lib/types";

export interface Punto {
  x: number;
  y: number;
}

/** Una zona del top 3 elegible donde Ubi puede pararse, junto a su medalla. */
export interface Parada {
  id: string;
  centroide: [number, number];
  /** 1 = oro, 2 = plata, 3 = bronce. */
  puesto: 1 | 2 | 3;
}

/** Las mismas zonas que el mapa marca con medalla: el top elegible por el Plan Regulador, hasta 3. */
export function paradasDe(resultado: ResultadoAnalisis | null): Parada[] {
  if (!resultado) return [];
  const porId = new Map(resultado.zonas.map((z) => [z.id, z]));
  return resultado.top
    .filter((z) => z.normativa.permitido === true)
    .slice(0, 3)
    .flatMap((z, i) => {
      const zona = porId.get(z.zona);
      return zona ? [{ id: z.zona, centroide: zona.centroide, puesto: (i + 1) as Parada["puesto"] }] : [];
    });
}

/** Avanza `paso` px en línea recta hacia `objetivo`; si queda más cerca que eso, llega. */
export function avanzar(actual: Punto, objetivo: Punto, paso: number): { punto: Punto; llegado: boolean } {
  const dx = objetivo.x - actual.x;
  const dy = objetivo.y - actual.y;
  const distancia = Math.hypot(dx, dy);
  if (distancia <= Math.max(paso, 0.5)) return { punto: { ...objetivo }, llegado: true };
  return { punto: { x: actual.x + (dx / distancia) * paso, y: actual.y + (dy / distancia) * paso }, llegado: false };
}

export interface Caja {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Mantiene a Ubi en el espacio libre del mapa (entre los rieles), aunque la zona quede fuera de la vista. */
export function limitar(p: Punto, caja: Caja): Punto {
  return {
    x: caja.x1 < caja.x0 ? (caja.x0 + caja.x1) / 2 : Math.min(caja.x1, Math.max(caja.x0, p.x)),
    y: caja.y1 < caja.y0 ? (caja.y0 + caja.y1) / 2 : Math.min(caja.y1, Math.max(caja.y0, p.y)),
  };
}

/** Lo que dice al llegar a la zona que eligió el usuario (sin cifras: los puntajes están en el panel). */
export const FRASE_PARADA: Record<Parada["puesto"], string> = {
  1: "¡Esta es tu medalla de oro! Su porqué está en el panel.",
  2: "Medalla de plata: mira qué la acerca al oro.",
  3: "Medalla de bronce: también vale la pena mirarla.",
};

/** Lo que dice cuando pasea solo entre las zonas del top. */
export const FRASES_PASEO: readonly string[] = [
  "Voy a darle una vuelta a esta otra…",
  "Mmm, esta también tiene lo suyo.",
  "Paseando por tus mejores zonas…",
];

/** Sin actividad este tiempo (y con resultado), Ubi sale a pasear a otra zona del top. */
export const PASEO_MS = 14_000;
/** Velocidad de caminata en pantalla. */
export const VELOCIDAD_PX_S = 240;

/** Distancia en metros entre dos puntos [lng, lat] (haversine). */
export function distanciaM(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/**
 * Cuánto tarda en caminar de una medalla a otra: algo más que el vuelo de la cámara (1,6 s), para que
 * se le vea llegar con la cámara ya quieta; más si las zonas están lejos, con tope.
 */
export function duracionTramoMs(metros: number): number {
  return Math.round(Math.min(3600, Math.max(2200, 1800 + metros * 0.6)));
}

/** Punto a la fracción `k` (0 a 1) del tramo entre `a` y `b`. */
export function interpolar(a: [number, number], b: [number, number], k: number): [number, number] {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

/** Arranca y frena suave (ease in-out). */
export function suavizar(k: number): number {
  const x = Math.min(1, Math.max(0, k));
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

/** La siguiente zona del paseo: la que sigue a la actual en el orden del top. */
export function siguienteParada(paradas: Parada[], actual: string | null): Parada | null {
  if (paradas.length < 2) return null;
  const i = paradas.findIndex((p) => p.id === actual);
  return paradas[(i + 1) % paradas.length];
}
