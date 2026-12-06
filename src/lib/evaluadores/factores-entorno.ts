import { bbox, distance, pointToLineDistance } from "@turf/turf";
import type { BBox } from "geojson";
import type { Evaluador, Evidencia, Fuente, ResultadoEvaluador, Zona } from "../types";
import { CATALOGO_FACTORES } from "../factores";
import avisosProvidencia from "../../../data/avisos/providencia.json";
import avisosNunoa from "../../../data/avisos/nunoa.json";
import avisosLasCondes from "../../../data/avisos/las-condes.json";
import avisosLaFlorida from "../../../data/avisos/la-florida.json";
import { contarEnRadio } from "./competencia";
import { censoUBI, sueloUBI } from "./datos-comunas";
import { agregarVecindario } from "./demanda-censo";
import { valorSueloZona } from "./costo-sii";
import { crearIndice } from "./indice-espacial";
import { datosNegocios, datosOsm, type DatosNegocios, type DatosOsm } from "./osm-datos";
import { percentil } from "./percentil";

/** Aviso de arriendo con lo que necesitan Locales disponibles y Arriendo por m². */
export interface AvisoArriendo {
  coordenadas: [number, number] | null;
  superficieM2: number | null;
  precioArriendoMensualCLP: number | null;
}

export interface DatosEntorno {
  negocios: DatosNegocios;
  osm: Pick<DatosOsm, "fuente" | "metro" | "paraderos" | "viasPrincipales">;
  avisos: { fuente: Fuente; avisos: AvisoArriendo[] };
  /** Personas que viven a `radioM` del centro (Censo); null si no hay manzanas censadas cerca. */
  personasA: (centro: [number, number], radioM: number) => number | null;
  /** Valor fiscal del suelo de la zona ($/m²); undefined si no hay muestra. */
  sueloDe: (zona: Zona) => number | undefined;
  fuentes: { censo: Fuente; suelo: Fuente };
}

export type FactorEntorno =
  | "movimiento_calle"
  | "variedad_comercio"
  | "frente_avenida"
  | "pocos_vecinos"
  | "nivel_barrio"
  | "locales_disponibles"
  | "arriendo_m2";

const RADIO_CALLE_M = 300;
const RADIO_VECINOS_M = 300;
const RADIO_LOCALES_M = 500;
const RADIO_ARRIENDO_M = 800;
const AVENIDA_PLENO_M = 40;
const AVENIDA_CERO_M = 200;
const NEUTRO = 50;
const METROS_POR_GRADO_CONSERVADOR = 110_000;

/** 100 hasta `pleno` metros, 0 desde `cero` metros y lineal entre medio. */
export function puntajeLineal(d: number, pleno: number, cero: number): number {
  if (d <= pleno) return 100;
  if (d >= cero) return 0;
  return Math.round((100 * (cero - d)) / (cero - pleno));
}

const mediana = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const conDetalle = (f: Fuente, detalle: string): Fuente => ({ ...f, detalle: `${detalle}; ${f.detalle ?? ""}`.trim() });

/**
 * Percentil de cada zona entre las zonas con dato (directo, o inverso si `menosEsMejor`). Las zonas
 * sin dato quedan con `sinDato` y puntaje neutro.
 */
function porPercentil(
  factor: FactorEntorno,
  zonas: Zona[],
  valores: (number | null)[],
  menosEsMejor: boolean,
  evidencia: (valor: number | null, i: number) => Evidencia[],
  fuente: Fuente,
): ResultadoEvaluador[] {
  const ordenada = valores.filter((v): v is number => v !== null).sort((a, b) => a - b);
  return zonas.map((zona, i) => {
    const v = valores[i];
    if (v === null) return { zona: zona.id, dimension: factor, puntaje: NEUTRO, evidencia: evidencia(null, i), fuente: [fuente], sinDato: true };
    const p = percentil(v, ordenada);
    return { zona: zona.id, dimension: factor, puntaje: menosEsMejor ? 100 - p : p, evidencia: evidencia(v, i), fuente: [fuente] };
  });
}

/** Factores de la calle (movimiento, variedad, avenida), del local (avisos) y del barrio (vecinos, suelo). */
export function crearEvaluadoresEntorno(datos: DatosEntorno): Record<FactorEntorno, Evaluador> {
  const negocios = datos.negocios.negocios.features.map((f) => ({ p: f.geometry.coordinates as [number, number], etiqueta: f.properties.etiqueta }));
  // Índices por celda: con todas las comunas, recorrer cada lista entera por cada zona costaba ~0,5 s por búsqueda.
  const aPunto = (p: [number, number]) => p;
  const indiceNegocios = crearIndice(negocios, (n) => n.p);
  const indicePuntosNegocios = crearIndice(negocios.map((n) => n.p), aPunto);
  const indiceParaderos = crearIndice(datos.osm.paraderos.features.map((f) => f.geometry.coordinates as [number, number]), aPunto);
  const indiceAccesos = crearIndice(datos.osm.metro.features.filter((f) => f.properties.tipo === "entrada").map((f) => f.geometry.coordinates as [number, number]), aPunto);
  const contarCerca = (indice: typeof indiceParaderos, centro: [number, number]) => contarEnRadio(indice.cercanos(centro, RADIO_CALLE_M), centro, RADIO_CALLE_M);
  const vias = datos.osm.viasPrincipales.features.map((f) => ({ f, caja: bbox(f) as BBox }));
  const avisos = datos.avisos.avisos.filter((a): a is AvisoArriendo & { coordenadas: [number, number] } => Array.isArray(a.coordenadas));
  const conPrecio = avisos.filter((a) => (a.superficieM2 ?? 0) > 0 && (a.precioArriendoMensualCLP ?? 0) > 0);
  const nombre = (f: FactorEntorno) => CATALOGO_FACTORES[f].nombre;

  const tiposCerca = (centro: [number, number]) => {
    const dLat = RADIO_CALLE_M / METROS_POR_GRADO_CONSERVADOR;
    const dLng = RADIO_CALLE_M / (METROS_POR_GRADO_CONSERVADOR * Math.cos((centro[1] * Math.PI) / 180));
    const tipos = new Set<string>();
    for (const n of indiceNegocios.cercanos(centro, RADIO_CALLE_M)) {
      if (Math.abs(n.p[0] - centro[0]) > dLng || Math.abs(n.p[1] - centro[1]) > dLat) continue;
      if (distance(centro, n.p, { units: "meters" }) <= RADIO_CALLE_M) tipos.add(n.etiqueta);
    }
    return tipos.size;
  };

  const viaCercana = (centro: [number, number]) => {
    const dLat = AVENIDA_CERO_M / METROS_POR_GRADO_CONSERVADOR;
    const dLng = AVENIDA_CERO_M / (METROS_POR_GRADO_CONSERVADOR * Math.cos((centro[1] * Math.PI) / 180));
    let mejor: { d: number; nombre?: string } | undefined;
    for (const { f, caja } of vias) {
      if (centro[0] < caja[0] - dLng || centro[0] > caja[2] + dLng || centro[1] < caja[1] - dLat || centro[1] > caja[3] + dLat) continue;
      const d = pointToLineDistance(centro, f, { units: "meters" });
      if (d < AVENIDA_CERO_M && (!mejor || d < mejor.d)) mejor = { d, nombre: f.properties.nombre };
    }
    return mejor;
  };

  const sinAvisos = (factor: FactorEntorno, radioM: number): Evaluador => (_perfil, zonas) =>
    zonas.map((zona) => ({
      zona: zona.id,
      dimension: factor,
      puntaje: NEUTRO,
      evidencia: [{ dato: `Avisos de arriendo a ${radioM} m`, valor: "sin dato", fuente: conDetalle(datos.avisos.fuente, "Sin avisos en los datos") }],
      fuente: [datos.avisos.fuente],
      sinDato: true,
    }));

  const movimiento_calle: Evaluador = (_perfil, zonas) => {
    const fuente = conDetalle(datos.osm.fuente, `Negocios OSM, paraderos y accesos de Metro a ${RADIO_CALLE_M} m del centroide`);
    const partes = zonas.map((z) => ({
      negocios: contarCerca(indicePuntosNegocios, z.centroide),
      paraderos: contarCerca(indiceParaderos, z.centroide),
      accesos: contarCerca(indiceAccesos, z.centroide),
    }));
    return porPercentil("movimiento_calle", zonas, partes.map((p) => p.negocios + p.paraderos + p.accesos), false, (v, i) => [
      { dato: `Puntos que atraen gente a ${RADIO_CALLE_M} m (negocios + paraderos + accesos de Metro)`, valor: v ?? "sin dato", fuente },
      { dato: `Negocios a ${RADIO_CALLE_M} m`, valor: partes[i].negocios, unidad: "locales", fuente },
      { dato: `Paraderos a ${RADIO_CALLE_M} m`, valor: partes[i].paraderos, unidad: "paraderos", fuente },
      { dato: `Accesos de Metro a ${RADIO_CALLE_M} m`, valor: partes[i].accesos, unidad: "accesos", fuente },
    ], fuente);
  };

  const variedad_comercio: Evaluador = (_perfil, zonas) => {
    const fuente = conDetalle(datos.negocios.fuente, `Etiquetas OSM distintas a ${RADIO_CALLE_M} m del centroide`);
    return porPercentil("variedad_comercio", zonas, zonas.map((z) => tiposCerca(z.centroide)), false, (v) => [
      { dato: `Tipos distintos de negocio a ${RADIO_CALLE_M} m`, valor: v ?? "sin dato", unidad: "tipos", fuente },
    ], fuente);
  };

  const frente_avenida: Evaluador = (_perfil, zonas) => {
    const fuente = conDetalle(datos.osm.fuente, `Vías principales; 100 a ≤ ${AVENIDA_PLENO_M} m, 0 a ≥ ${AVENIDA_CERO_M} m`);
    return zonas.map((zona) => {
      const via = viaCercana(zona.centroide);
      return {
        zona: zona.id,
        dimension: "frente_avenida",
        puntaje: via ? puntajeLineal(via.d, AVENIDA_PLENO_M, AVENIDA_CERO_M) : 0,
        evidencia: [
          via
            ? { dato: `Distancia a la vía principal más cercana${via.nombre ? ` (${via.nombre})` : ""}`, valor: Math.round(via.d), unidad: "m", fuente }
            : { dato: `Vía principal a ${AVENIDA_CERO_M} m`, valor: "no hay", fuente },
        ],
        fuente: [datos.osm.fuente],
      };
    });
  };

  const pocos_vecinos: Evaluador = (_perfil, zonas) => {
    const fuente = conDetalle(datos.fuentes.censo, `Personas que viven a ${RADIO_VECINOS_M} m del centroide; menos es mejor`);
    return porPercentil("pocos_vecinos", zonas, zonas.map((z) => datos.personasA(z.centroide, RADIO_VECINOS_M)), true, (v) => [
      { dato: `Personas que viven a ${RADIO_VECINOS_M} m`, valor: v ?? "sin dato", ...(v === null ? {} : { unidad: "personas" }), fuente },
    ], fuente);
  };

  const nivel_barrio: Evaluador = (_perfil, zonas) => {
    const fuente = conDetalle(datos.fuentes.suelo, "Valor fiscal del suelo por m²: más caro, más puntaje (indicador del nivel del barrio)");
    return porPercentil("nivel_barrio", zonas, zonas.map((z) => datos.sueloDe(z) ?? null), false, (v) => [
      { dato: "Valor fiscal del suelo", valor: v === null ? "sin dato" : Math.round(v), ...(v === null ? {} : { unidad: "$/m²" }), fuente },
    ], fuente);
  };

  const locales_disponibles: Evaluador = avisos.length === 0
    ? sinAvisos("locales_disponibles", RADIO_LOCALES_M)
    : (_perfil, zonas) => {
        const fuente = conDetalle(datos.avisos.fuente, `Avisos de arriendo a ${RADIO_LOCALES_M} m del centroide`);
        const puntos = avisos.map((a) => a.coordenadas);
        return porPercentil("locales_disponibles", zonas, zonas.map((z) => contarEnRadio(puntos, z.centroide, RADIO_LOCALES_M)), false, (v) => [
          { dato: `${nombre("locales_disponibles")} (avisos a ${RADIO_LOCALES_M} m)`, valor: v ?? "sin dato", unidad: "avisos", fuente },
        ], fuente);
      };

  const arriendo_m2: Evaluador = (_perfil, zonas) => {
    const fuente = conDetalle(datos.avisos.fuente, `Mediana del arriendo mensual por m² de los avisos a ${RADIO_ARRIENDO_M} m; más barato es mejor`);
    const medianas = zonas.map((z) => {
      const cerca = conPrecio.filter((a) => distance(z.centroide, a.coordenadas, { units: "meters" }) <= RADIO_ARRIENDO_M);
      return cerca.length ? Math.round(mediana(cerca.map((a) => a.precioArriendoMensualCLP! / a.superficieM2!))) : null;
    });
    return porPercentil("arriendo_m2", zonas, medianas, true, (v) => [
      { dato: `Arriendo mensual por m² (mediana de avisos a ${RADIO_ARRIENDO_M} m)`, valor: v ?? "sin dato", ...(v === null ? {} : { unidad: "$/m²" }), fuente },
    ], fuente);
  };

  return { movimiento_calle, variedad_comercio, frente_avenida, pocos_vecinos, nivel_barrio, locales_disponibles, arriendo_m2 };
}

type ArchivoAvisos = { fuente: Fuente; comuna?: string; avisos: AvisoArriendo[] };
const ARCHIVOS_AVISOS = [avisosProvidencia, avisosNunoa, avisosLasCondes, avisosLaFlorida] as unknown as ArchivoAvisos[];

/** Evaluadores con los datos reales: OSM, avisos de data/avisos/*.json, Censo 2024 y suelo SII. */
export const evaluadoresEntorno = crearEvaluadoresEntorno({
  negocios: datosNegocios,
  osm: datosOsm,
  avisos: {
    fuente: { ...ARCHIVOS_AVISOS[0].fuente, detalle: "Avisos de arriendo de locales y oficinas (data/avisos), Providencia, Ñuñoa, Las Condes y La Florida" },
    avisos: ARCHIVOS_AVISOS.flatMap((a) => a.avisos),
  },
  personasA: (centro, radioM) => {
    const { manzanas, totales } = agregarVecindario(centro, radioM);
    return manzanas === 0 ? null : totales.n_per ?? 0;
  },
  sueloDe: valorSueloZona,
  fuentes: { censo: censoUBI.fuente, suelo: sueloUBI.fuente },
});
