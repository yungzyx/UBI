import { bbox, distance, pointToLineDistance } from "@turf/turf";
import type { BBox, FeatureCollection, LineString, Point } from "geojson";
import type { Evaluador, Fuente, Perfil, ResultadoEvaluador, Zona } from "../types";
import { datosOsm, type PropiedadesMetro, type PropiedadesParadero, type PropiedadesVia } from "./osm-datos";

/**
 * Parámetros de la fórmula de Accesibilidad (todos en metros salvo los pesos).
 * - Metro: 100 puntos hasta `metroPlenoM`, baja lineal a 0 en `metroCeroM`.
 * - Paraderos: cuenta los paraderos a `radioParaderosM`; `paraderosPleno` o más dan 100.
 * - Vía principal: 100 si hay trunk/primary/secondary a `radioViaM` o menos, 0 si no.
 */
export const PARAMETROS_ACCESIBILIDAD = {
  metroPlenoM: 300,
  metroCeroM: 1200,
  radioParaderosM: 300,
  paraderosPleno: 6,
  radioViaM: 150,
  pesos: { metro: 0.5, paraderos: 0.3, via: 0.2 },
} as const;

export interface DatosAccesibilidad {
  fuente: Fuente;
  metro: FeatureCollection<Point, PropiedadesMetro>;
  paraderos: FeatureCollection<Point, PropiedadesParadero>;
  viasPrincipales: FeatureCollection<LineString, PropiedadesVia>;
}

export interface MedicionAccesibilidad {
  /** Distancia en metros al acceso o estación de Metro más cercano; Infinity si no hay Metro en los datos. */
  distanciaMetroM: number;
  /** Nombre de la estación más cercana a ese acceso. */
  estacionMetro?: string;
  paraderos: number;
  /** Distancia en metros a la vía principal más cercana dentro de `radioViaM`; null si no hay ninguna. */
  distanciaViaM: number | null;
  nombreVia?: string;
}

const METROS_POR_GRADO_CONSERVADOR = 110_000;

function deltas(lat: number, metros: number) {
  return { dLat: metros / METROS_POR_GRADO_CONSERVADOR, dLng: metros / (METROS_POR_GRADO_CONSERVADOR * Math.cos((lat * Math.PI) / 180)) };
}

/** Subpuntajes 0-100 y puntaje final 0-100 según `PARAMETROS_ACCESIBILIDAD`. */
export function puntajeAccesibilidad(m: MedicionAccesibilidad) {
  const p = PARAMETROS_ACCESIBILIDAD;
  const metro = Math.min(1, Math.max(0, (p.metroCeroM - m.distanciaMetroM) / (p.metroCeroM - p.metroPlenoM))) * 100;
  const paraderos = (Math.min(m.paraderos, p.paraderosPleno) / p.paraderosPleno) * 100;
  const via = m.distanciaViaM === null ? 0 : 100;
  const puntaje = Math.round(p.pesos.metro * metro + p.pesos.paraderos * paraderos + p.pesos.via * via);
  return { metro: Math.round(metro), paraderos: Math.round(paraderos), via, puntaje };
}

/** Prepara las capas una vez y devuelve la función que mide un punto [lng, lat]. */
export function crearMedidor(datos: DatosAccesibilidad) {
  const p = PARAMETROS_ACCESIBILIDAD;
  const estaciones = datos.metro.features.filter((f) => f.properties.tipo === "estacion");
  const accesos = datos.metro.features;
  const paraderos = datos.paraderos.features.map((f) => f.geometry.coordinates as [number, number]);
  const vias = datos.viasPrincipales.features.map((f) => ({ f, caja: bbox(f) as BBox }));

  const estacionDe = (punto: [number, number]) => {
    let mejor: { nombre?: string; d: number } = { d: Infinity };
    for (const e of estaciones) {
      const d = distance(punto, e.geometry.coordinates, { units: "meters" });
      if (d < mejor.d) mejor = { nombre: e.properties.nombre, d };
    }
    return mejor.nombre;
  };

  return (centro: [number, number]): MedicionAccesibilidad => {
    let distanciaMetroM = Infinity;
    let acceso: (typeof accesos)[number] | undefined;
    for (const a of accesos) {
      const d = distance(centro, a.geometry.coordinates, { units: "meters" });
      if (d < distanciaMetroM) {
        distanciaMetroM = d;
        acceso = a;
      }
    }
    const estacionMetro = acceso
      ? acceso.properties.tipo === "estacion"
        ? acceso.properties.nombre
        : estacionDe(acceso.geometry.coordinates as [number, number])
      : undefined;

    const r = deltas(centro[1], p.radioParaderosM);
    let nParaderos = 0;
    for (const q of paraderos) {
      if (Math.abs(q[0] - centro[0]) > r.dLng || Math.abs(q[1] - centro[1]) > r.dLat) continue;
      if (distance(centro, q, { units: "meters" }) <= p.radioParaderosM) nParaderos++;
    }

    const v = deltas(centro[1], p.radioViaM);
    let distanciaViaM: number | null = null;
    let nombreVia: string | undefined;
    for (const { f, caja } of vias) {
      if (centro[0] < caja[0] - v.dLng || centro[0] > caja[2] + v.dLng || centro[1] < caja[1] - v.dLat || centro[1] > caja[3] + v.dLat) continue;
      const d = pointToLineDistance(centro, f, { units: "meters" });
      if (d <= p.radioViaM && (distanciaViaM === null || d < distanciaViaM)) {
        distanciaViaM = d;
        nombreVia = f.properties.nombre;
      }
    }

    return { distanciaMetroM, estacionMetro, paraderos: nParaderos, distanciaViaM, nombreVia };
  };
}

/**
 * Evaluadores de acceso, uno por factor, medidos desde el `centroide` de cada zona. Son absolutos
 * (no dependen de las otras zonas) y cada uno trae su medición con su unidad y su Fuente OSM:
 *
 * - `acceso_metro`: 100 si el acceso o estación de Metro más cercano está a ≤ 300 m, 0 a ≥ 1.200 m, lineal entre medio.
 * - `acceso_buses`: 100 × min(paraderos de bus a ≤ 300 m, 6) / 6.
 * - `acceso_vehicular`: 100 si hay una vía trunk/primary/secondary a ≤ 150 m, si no 0.
 *
 * La medición de cada centroide se hace una vez y la comparten los tres.
 */
export function crearEvaluadoresAcceso(datos: DatosAccesibilidad) {
  const medidor = crearMedidor(datos);
  const memo = new Map<string, MedicionAccesibilidad>();
  const medir = (c: [number, number]) => {
    const clave = `${c[0]},${c[1]}`;
    let m = memo.get(clave);
    if (!m) {
      m = medidor(c);
      memo.set(clave, m);
    }
    return m;
  };
  const p = PARAMETROS_ACCESIBILIDAD;
  const fuente = (detalle: string): Fuente => ({ ...datos.fuente, detalle: `${detalle}; ${datos.fuente.detalle ?? ""}`.trim() });
  const fuenteMetro = fuente("railway=subway_entrance y estaciones de Metro, distancia desde el centroide de la zona");
  const fuenteParaderos = fuente(`highway=bus_stop y public_transport=platform con bus=yes a ${p.radioParaderosM} m o menos del centroide`);
  const fuenteVia = fuente(`highway=trunk|primary|secondary a ${p.radioViaM} m o menos del centroide`);

  const crear =
    (dimension: "acceso_metro" | "acceso_buses" | "acceso_vehicular", medicion: (m: MedicionAccesibilidad) => Pick<ResultadoEvaluador, "puntaje" | "evidencia">) =>
    (_perfil: Perfil, zonas: Zona[]): ResultadoEvaluador[] =>
      zonas.map((zona) => ({ zona: zona.id, dimension, ...medicion(medir(zona.centroide)), fuente: [datos.fuente] }));

  const acceso_metro = crear("acceso_metro", (m) => {
    const finito = Number.isFinite(m.distanciaMetroM);
    return {
      puntaje: puntajeAccesibilidad(m).metro,
      evidencia: [
        {
          dato: `Distancia al acceso de Metro más cercano${finito && m.estacionMetro ? ` (estación ${m.estacionMetro})` : ""}`,
          valor: finito ? Math.round(m.distanciaMetroM) : "sin dato",
          unidad: finito ? "m" : undefined,
          fuente: fuenteMetro,
        },
      ],
    };
  });
  const acceso_buses = crear("acceso_buses", (m) => ({
    puntaje: puntajeAccesibilidad(m).paraderos,
    evidencia: [{ dato: `Paraderos de bus a ${p.radioParaderosM} m`, valor: m.paraderos, unidad: "paraderos", fuente: fuenteParaderos }],
  }));
  const acceso_vehicular = crear("acceso_vehicular", (m) => ({
    puntaje: puntajeAccesibilidad(m).via,
    evidencia: [
      m.distanciaViaM === null
        ? { dato: `Vía principal a ${p.radioViaM} m`, valor: "no hay", fuente: fuenteVia }
        : {
            dato: `Distancia a la vía principal más cercana${m.nombreVia ? ` (${m.nombreVia})` : ""}`,
            valor: Math.round(m.distanciaViaM),
            unidad: "m",
            fuente: fuenteVia,
          },
    ],
  }));
  return { acceso_metro, acceso_buses, acceso_vehicular } satisfies Record<string, Evaluador>;
}

const acceso = crearEvaluadoresAcceso(datosOsm);

/** Evaluadores de acceso con los datos OSM precargados de Providencia. */
export const evaluarAccesoMetro: Evaluador = acceso.acceso_metro;
export const evaluarAccesoBuses: Evaluador = acceso.acceso_buses;
export const evaluarAccesoVehicular: Evaluador = acceso.acceso_vehicular;
