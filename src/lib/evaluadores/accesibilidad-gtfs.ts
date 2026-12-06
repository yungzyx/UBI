import * as turf from "@turf/turf";
import { crearIndice, distanciaM } from "./indice-espacial";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { transporteUBI as transporteJson } from "./datos-comunas";
import { zonasProvidencia } from "@/lib/normativa/grilla";
import { aligerarEvidencia } from "./evidencia-ligera";
import { percentil } from "./percentil";
import type { Evaluador, Evidencia, Fuente, ResultadoEvaluador, Zona } from "@/lib/types";

// Evaluador de Accesibilidad: qué tan fácil es llegar a la zona en transporte público, según el GTFS
// oficial del DTPM. No depende del giro ni del público: mide la zona.

export interface Parada {
  id: string;
  nombre: string;
  modo: "metro" | "bus" | "tren";
  coordenadas: [number, number];
  servicios: string[];
  /** Salidas programadas por esta parada en un día hábil (martes), ambos sentidos. */
  salidasDiaHabil: number;
  /** Salidas por hora en la punta mañana de día hábil (07:00-09:00), ambos sentidos. */
  salidasPorHoraPunta: number;
}

export const transporte = transporteJson as unknown as { fuente: Fuente; paradas: Parada[] };
const FUENTE = transporte.fuente;

/** Franja alrededor de la zona donde un paradero de bus cuenta como cercano (~4 min a pie). */
export const RADIO_BUS_M = 300;

const estaciones = transporte.paradas.filter((p) => p.modo === "metro" || p.modo === "tren");
const paraderos = transporte.paradas.filter((p) => p.modo === "bus");

const metros = (a: [number, number], b: [number, number]) => distanciaM(a, b);

const indiceParaderos = crearIndice(paraderos, (p) => p.coordenadas);

export function estacionMasCercana(punto: [number, number]): { estacion: Parada; distanciaM: number } {
  // Con las 34 comunas hay cientos de estaciones: se elige la más cercana con una distancia plana barata
  // y solo a esa se le calcula la distancia exacta.
  const k = Math.cos((punto[1] * Math.PI) / 180);
  let elegida = estaciones[0];
  let min = Infinity;
  for (const e of estaciones) {
    const dx = (e.coordenadas[0] - punto[0]) * k;
    const dy = e.coordenadas[1] - punto[1];
    const d2 = dx * dx + dy * dy;
    if (d2 < min) {
      min = d2;
      elegida = e;
    }
  }
  return { estacion: elegida, distanciaM: metros(punto, elegida.coordenadas) };
}

const entornos = new Map<string, Feature<Polygon | MultiPolygon>>();
function entorno(zona: Pick<Zona, "id" | "geometria">) {
  let e = entornos.get(zona.id);
  if (!e) {
    e = turf.buffer(turf.feature(zona.geometria), RADIO_BUS_M / 1000, { units: "kilometers", steps: 4 })!;
    entornos.set(zona.id, e);
  }
  return e;
}

/**
 * Paraderos de bus en la zona o a menos de RADIO_BUS_M, los servicios distintos que pasan por ellos y el
 * paradero con más buses por hora en la punta mañana (el que usaría un cliente de la zona).
 */
export function busesCercanos(zona: Pick<Zona, "id" | "geometria">): {
  paraderos: Parada[];
  servicios: string[];
  mejor?: Parada;
} {
  const area = entorno(zona);
  const [minX, minY, maxX, maxY] = turf.bbox(area);
  const cerca = indiceParaderos.enCaja(minX, minY, maxX, maxY).filter(({ coordenadas: [x, y] }) =>
    x >= minX && x <= maxX && y >= minY && y <= maxY && turf.booleanPointInPolygon([x, y], area),
  );
  const mejor = cerca.reduce<Parada | undefined>((m, p) => (!m || p.salidasPorHoraPunta > m.salidasPorHoraPunta ? p : m), undefined);
  return { paraderos: cerca, servicios: [...new Set(cerca.flatMap((p) => p.servicios))].sort(), mejor };
}

/** Buses por hora en punta mañana del paradero mejor servido cerca de la zona (0 si no hay). */
const busesPorHora = (zona: Pick<Zona, "id" | "geometria">) => busesCercanos(zona).mejor?.salidasPorHoraPunta ?? 0;

let referencia: { metro: number[]; bus: number[] } | undefined;
function distribucion() {
  referencia ??= {
    metro: zonasProvidencia.map((z) => estacionMasCercana(z.centroide).distanciaM).sort((a, b) => a - b),
    bus: zonasProvidencia.map((z) => busesPorHora(z)).sort((a, b) => a - b),
  };
  return referencia;
}

/** Factores del catálogo que cubre este evaluador (types.ts separa metro y buses). */
export type FactorAcceso = "acceso_metro" | "acceso_buses";

export function evaluarAccesibilidadZona(zona: Zona, factor: FactorAcceso = "acceso_metro"): ResultadoEvaluador {
  const { estacion, distanciaM } = estacionMasCercana(zona.centroide);
  const bus = busesCercanos(zona);
  const ref = distribucion();
  // Más cerca del metro → mejor (se invierte el percentil). Más buses por hora en el paradero cercano → mejor.
  const pMetro = 100 - percentil(distanciaM, ref.metro);
  const pBus = percentil(busesPorHora(zona), ref.bus);
  const puntaje = Math.round(factor === "acceso_metro" ? pMetro : pBus);

  const evidencia: Evidencia[] = [
    {
      dato: "Estación de metro más cercana al centro de la zona",
      valor: `${estacion.nombre} (${estacion.servicios.join(", ")})`,
      fuente: FUENTE,
    },
    { dato: "Distancia a esa estación", valor: Math.round(distanciaM / 10) * 10, unidad: "m", fuente: FUENTE },
    {
      dato: "Trenes por hora en esa estación, punta mañana de día hábil (ambos sentidos)",
      valor: estacion.salidasPorHoraPunta,
      unidad: "trenes/h",
      fuente: FUENTE,
    },
    {
      dato: `Paraderos de bus en la zona o a menos de ${RADIO_BUS_M} m`,
      valor: bus.paraderos.length,
      unidad: "paraderos",
      fuente: FUENTE,
    },
    { dato: "Servicios de bus distintos en esos paraderos", valor: bus.servicios.length, unidad: "servicios", fuente: FUENTE },
    {
      dato: "Paradero mejor servido: buses por hora en punta mañana de día hábil (ambos sentidos)",
      valor: bus.mejor ? `${bus.mejor.salidasPorHoraPunta} (${bus.mejor.nombre})` : 0,
      unidad: "buses/h",
      fuente: FUENTE,
    },
    {
      dato: "Percentiles entre las zonas de Providencia",
      valor: `cercanía al metro ${pMetro}, frecuencia de buses ${pBus} (este factor usa ${factor === "acceso_metro" ? "el primero" : "el segundo"})`,
      fuente: FUENTE,
    },
  ];
  if (bus.servicios.length) {
    evidencia.push({
      dato: "Servicios de bus",
      valor: bus.servicios.slice(0, 12).join(", ") + (bus.servicios.length > 12 ? "…" : ""),
      fuente: FUENTE,
    });
  }
  // Cada factor muestra solo su parte: metro (estación, distancia, trenes) o buses (paraderos, servicios).
  const delFactor = evidencia.filter((e) =>
    e.dato.startsWith("Percentiles") || (factor === "acceso_metro" ? /metro|estación|Trenes/i.test(e.dato) : /bus|Paradero/i.test(e.dato)),
  );
  return { zona: zona.id, dimension: factor, puntaje, evidencia: aligerarEvidencia(delFactor, [FUENTE]), fuente: [FUENTE] };
}

/** Factor acceso_metro (GTFS DTPM): cercanía del centro de la zona a la estación más próxima. Igual para todo giro. */
export const evaluarAccesoMetroGtfs: Evaluador = (_perfil, zonas) =>
  zonas.map((z) => evaluarAccesibilidadZona(z, "acceso_metro"));

/** Factor acceso_buses (GTFS DTPM): buses por hora en el paradero mejor servido a ≤300 m. Igual para todo giro. */
export const evaluarAccesoBusesGtfs: Evaluador = (_perfil, zonas) =>
  zonas.map((z) => evaluarAccesibilidadZona(z, "acceso_buses"));
