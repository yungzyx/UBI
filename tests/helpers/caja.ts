import * as turf from "@turf/turf";
import { manzanasCenso } from "@/lib/evaluadores/demanda-censo";

/**
 * Caja [oeste, sur, este, norte] de las manzanas del Censo de todas las comunas cargadas, agrandada
 * `margen` grados (0,01° ≈ 1,1 km). Los tests de datos la usan para comprobar que todo cae cerca de ellas,
 * sin fijar a mano la caja de cada comuna nueva.
 */
export function cajaComunas(margen: number): [number, number, number, number] {
  const [o, s, e, n] = turf.bbox({ type: "FeatureCollection", features: manzanasCenso.features } as never);
  return [o - margen, s - margen, e + margen, n + margen];
}
