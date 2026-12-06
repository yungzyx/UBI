// Índice por celdas de puntos [lng, lat]. Con las 34 comunas hay decenas de miles de paraderos, locales y
// muestras de suelo: recorrerlos todos por cada zona (≈10.000 por análisis) tardaba decenas de segundos.
// El índice solo devuelve candidatos de las celdas que tocan la caja pedida; quien lo usa mide la distancia exacta.

const CELDA_GRADOS = 0.005; // ~550 m

export interface IndiceEspacial<T> {
  /** Elementos de las celdas que tocan la caja, en el orden original y sin repetir. */
  enCaja(minX: number, minY: number, maxX: number, maxY: number): T[];
  /** Elementos que pueden estar a `radioM` o menos de `centro` (caja con holgura). */
  cercanos(centro: readonly [number, number], radioM: number): T[];
}

export function crearIndice<T>(items: readonly T[], coord: (t: T) => readonly [number, number]): IndiceEspacial<T> {
  const celdas = new Map<string, number[]>();
  items.forEach((t, i) => {
    const [x, y] = coord(t);
    const k = `${Math.floor(x / CELDA_GRADOS)}:${Math.floor(y / CELDA_GRADOS)}`;
    const lista = celdas.get(k);
    if (lista) lista.push(i);
    else celdas.set(k, [i]);
  });
  const enCaja = (minX: number, minY: number, maxX: number, maxY: number): T[] => {
    const indices: number[] = [];
    for (let cx = Math.floor(minX / CELDA_GRADOS); cx <= Math.floor(maxX / CELDA_GRADOS); cx++) {
      for (let cy = Math.floor(minY / CELDA_GRADOS); cy <= Math.floor(maxY / CELDA_GRADOS); cy++) {
        const lista = celdas.get(`${cx}:${cy}`);
        if (lista) indices.push(...lista);
      }
    }
    return indices.sort((a, b) => a - b).map((i) => items[i]);
  };
  return {
    enCaja,
    cercanos: (centro, radioM) => {
      const dLat = (radioM * 1.05) / 110_000;
      const dLng = dLat / Math.cos((centro[1] * Math.PI) / 180);
      return enCaja(centro[0] - dLng, centro[1] - dLat, centro[0] + dLng, centro[1] + dLat);
    },
  };
}

const RADIO_TIERRA_M = 6_371_008.8; // el mismo que usa Turf

/** Distancia en metros entre dos puntos [lng, lat] (haversine, igual que `turf.distance` pero sin su costo por llamada). */
export function distanciaM(a: readonly [number, number], b: readonly [number, number]): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(a[1] * rad) * Math.cos(b[1] * rad);
  return 2 * RADIO_TIERRA_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
