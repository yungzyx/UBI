import { distance, lineString, pointToLineDistance } from "@turf/turf";
import type { Evaluador, Evidencia, Fuente, ResultadoEvaluador, Zona } from "../types";
import extraJson from "../../../data/osm/extra.json";
import { contarEnRadio } from "./competencia";
import { puntajeLineal } from "./factores-entorno";
import { percentil } from "./percentil";

type Punto = [number, number];

/** data/osm/extra.json (scripts/datos/osm-extra.ts). */
export interface DatosExtra {
  fuente: Fuente;
  estacionamientos: Punto[];
  parques: Punto[];
  bicicleteros: Punto[];
  ciclovias: { coordenadas: Punto[] }[];
  autopistas: { nombre?: string; coordenadas: Punto[] }[];
}

export type FactorExtra = "estacionamientos" | "parques" | "bicicleta" | "carga";

const RADIO_CONTEO_M = 400;
const RADIO_BICICLETEROS_M = 300;
const CICLOVIA_PLENO_M = 100;
const CICLOVIA_CERO_M = 600;
const CARGA_PLENO_M = 300;
const CARGA_CERO_M = 2000;
const NEUTRO = 50;
const METROS_POR_GRADO_CONSERVADOR = 110_000;

const conDetalle = (f: Fuente, detalle: string): Fuente => ({ ...f, detalle: `${detalle}; ${f.detalle ?? ""}`.trim() });

/** Línea más cercana a `centro` dentro de `maxM` (prefiltro por caja), o undefined. */
function lineaCercana<T extends { coordenadas: Punto[] }>(lineas: { l: T; caja: [number, number, number, number] }[], centro: Punto, maxM: number) {
  const dLat = maxM / METROS_POR_GRADO_CONSERVADOR;
  const dLng = maxM / (METROS_POR_GRADO_CONSERVADOR * Math.cos((centro[1] * Math.PI) / 180));
  let mejor: { d: number; l: T } | undefined;
  for (const { l, caja } of lineas) {
    if (centro[0] < caja[0] - dLng || centro[0] > caja[2] + dLng || centro[1] < caja[1] - dLat || centro[1] > caja[3] + dLat) continue;
    const d = l.coordenadas.length === 1 ? distance(centro, l.coordenadas[0], { units: "meters" }) : pointToLineDistance(centro, lineString(l.coordenadas), { units: "meters" });
    if (d < maxM && (!mejor || d < mejor.d)) mejor = { d, l };
  }
  return mejor;
}

const conCaja = <T extends { coordenadas: Punto[] }>(lineas: T[]) =>
  lineas.map((l) => {
    const xs = l.coordenadas.map((p) => p[0]);
    const ys = l.coordenadas.map((p) => p[1]);
    return { l, caja: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as [number, number, number, number] };
  });

/**
 * Estacionamientos y Parques y plazas (conteo a 400 m, percentil directo), Llegar en bicicleta (distancia
 * a la ciclovía más cercana) y Acceso para carga y camiones (distancia a la autopista más cercana). Si el
 * archivo no trae datos de un factor (comuna no descargada), todas las zonas quedan sin dato.
 */
export function crearEvaluadoresExtra(datos: DatosExtra): Record<FactorExtra, Evaluador> {
  const ciclovias = conCaja(datos.ciclovias);
  const autopistas = conCaja(datos.autopistas);

  const sinDato = (factor: FactorExtra, dato: string): Evaluador => (_perfil, zonas) =>
    zonas.map((zona) => ({
      zona: zona.id,
      dimension: factor,
      puntaje: NEUTRO,
      evidencia: [{ dato, valor: "sin dato", fuente: conDetalle(datos.fuente, "Sin datos de OSM para este factor") }],
      fuente: [datos.fuente],
      sinDato: true,
    }));

  const conteo = (factor: "estacionamientos" | "parques", nombre: string, puntos: Punto[]): Evaluador => {
    const dato = `${nombre} a ${RADIO_CONTEO_M} m`;
    if (puntos.length === 0) return sinDato(factor, dato);
    const fuente = conDetalle(datos.fuente, `${nombre} a ${RADIO_CONTEO_M} m del centroide; percentil entre las zonas analizadas`);
    return (_perfil, zonas): ResultadoEvaluador[] => {
      const conteos = zonas.map((z) => contarEnRadio(puntos, z.centroide, RADIO_CONTEO_M));
      const ordenada = [...conteos].sort((a, b) => a - b);
      return zonas.map((zona, i) => ({
        zona: zona.id,
        dimension: factor,
        puntaje: percentil(conteos[i], ordenada),
        evidencia: [{ dato, valor: conteos[i], unidad: "lugares", fuente }],
        fuente: [datos.fuente],
      }));
    };
  };

  const porDistancia = (
    factor: "bicicleta" | "carga",
    lineas: ReturnType<typeof conCaja<{ nombre?: string; coordenadas: Punto[] }>>,
    pleno: number,
    cero: number,
    textos: { cerca: (nombre?: string) => string; lejos: string },
    extra?: (zona: Zona) => Evidencia[],
  ): Evaluador => {
    if (lineas.length === 0) return sinDato(factor, textos.lejos);
    const fuente = conDetalle(datos.fuente, `100 a ≤ ${pleno} m, 0 a ≥ ${cero} m del centroide`);
    return (_perfil, zonas) =>
      zonas.map((zona) => {
        const m = lineaCercana(lineas, zona.centroide, cero);
        return {
          zona: zona.id,
          dimension: factor,
          puntaje: m ? puntajeLineal(m.d, pleno, cero) : 0,
          evidencia: [
            m ? { dato: textos.cerca(m.l.nombre), valor: Math.round(m.d), unidad: "m", fuente } : { dato: textos.lejos, valor: "no hay", fuente },
            ...(extra?.(zona) ?? []),
          ],
          fuente: [datos.fuente],
        };
      });
  };

  const fuenteBicis = conDetalle(datos.fuente, `amenity=bicycle_parking a ${RADIO_BICICLETEROS_M} m del centroide`);
  return {
    estacionamientos: conteo("estacionamientos", "Estacionamientos", datos.estacionamientos),
    parques: conteo("parques", "Parques y plazas", datos.parques),
    bicicleta: porDistancia(
      "bicicleta",
      ciclovias,
      CICLOVIA_PLENO_M,
      CICLOVIA_CERO_M,
      { cerca: () => "Distancia a la ciclovía más cercana", lejos: `Ciclovía a ${CICLOVIA_CERO_M} m` },
      (zona) => [{ dato: `Estacionamientos de bicicletas a ${RADIO_BICICLETEROS_M} m`, valor: contarEnRadio(datos.bicicleteros, zona.centroide, RADIO_BICICLETEROS_M), unidad: "lugares", fuente: fuenteBicis }],
    ),
    carga: porDistancia("carga", autopistas, CARGA_PLENO_M, CARGA_CERO_M, {
      cerca: (nombre) => `Distancia a la autopista o vía troncal más cercana${nombre ? ` (${nombre})` : ""}`,
      lejos: `Autopista o vía troncal a ${CARGA_CERO_M} m`,
    }),
  };
}

/** Evaluadores con data/osm/extra.json. */
export const evaluadoresExtra = crearEvaluadoresExtra(extraJson as unknown as DatosExtra);
