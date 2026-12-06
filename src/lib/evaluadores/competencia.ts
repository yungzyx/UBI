import type { Evaluador, Evidencia, FactorId, Fuente, Perfil, ResultadoEvaluador, Zona } from "../types";
import { crearIndice, distanciaM } from "./indice-espacial";
import { datosNegocios, type DatosNegocios } from "./osm-datos";

/** Puntaje cuando no hay base de comparación (el análisis no eligió etiquetas, o hay una sola zona). */
export const PUNTAJE_NEUTRO_COMPETENCIA = 50;

const METROS_POR_GRADO_CONSERVADOR = 110_000;

/** Cuenta los puntos a `radioMetros` o menos de `centro` ([lng, lat]); prefiltra por bbox y mide con Turf. */
export function contarEnRadio(puntos: [number, number][], centro: [number, number], radioMetros: number): number {
  const dLat = radioMetros / METROS_POR_GRADO_CONSERVADOR;
  const dLng = radioMetros / (METROS_POR_GRADO_CONSERVADOR * Math.cos((centro[1] * Math.PI) / 180));
  let n = 0;
  for (const p of puntos) {
    if (Math.abs(p[0] - centro[0]) > dLng || Math.abs(p[1] - centro[1]) > dLat) continue;
    if (distanciaM(centro, p) <= radioMetros) n++;
  }
  return n;
}

/**
 * Percentil inverso del conteo de la zona entre las zonas analizadas:
 * puntaje = round(100 × (zonas con más locales + ½ × otras zonas con los mismos locales) / (N − 1)).
 * La zona con menos locales saca 100, la con más saca 0, y empates comparten puntaje.
 * Con una sola zona no hay con qué comparar y el puntaje es neutro (50).
 */
export function puntajePorPercentil(conteo: number, conteos: readonly number[]): number {
  if (conteos.length <= 1) return PUNTAJE_NEUTRO_COMPETENCIA;
  let mas = 0;
  let iguales = -1;
  for (const c of conteos) {
    if (c > conteo) mas++;
    else if (c === conteo) iguales++;
  }
  return Math.round((100 * (mas + iguales / 2)) / (conteos.length - 1));
}

function mediana(valores: readonly number[]): number {
  const orden = [...valores].sort((a, b) => a - b);
  const m = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[m] : (orden[m - 1] + orden[m]) / 2;
}

/** Qué contar, a qué radio y si tener más cerca suma ("agrupar", "atraer") o resta ("evitar"). */
export interface ConteoNegocios {
  etiquetas: string[];
  radioM: number;
  sentido: "evitar" | "agrupar" | "atraer";
}

export interface ConfigConteo {
  dimension: FactorId;
  /** Sustantivo de la evidencia, ej. "Competidores". */
  nombre: string;
  leer: (perfil: Perfil) => ConteoNegocios | undefined;
}

/**
 * Evaluador que cuenta negocios OSM (data/osm/negocios.json) alrededor del centroide de cada zona.
 * 1. Lee del perfil las etiquetas "clave=valor", el radio y el sentido que eligió el análisis del negocio.
 * 2. Cuenta los negocios con esas etiquetas a `radioM` o menos.
 * 3. Puntaje 0-100 relativo a las zonas analizadas en la misma llamada: percentil inverso si el
 *    sentido es "evitar" (menos es mejor) y percentil directo si es "agrupar" o "atraer".
 * Sin parámetros: 50 para todas, con la razón en la evidencia.
 */
export function crearEvaluadorConteo(datos: DatosNegocios, config: ConfigConteo) {
  const porEtiqueta = new Map<string, [number, number][]>();
  for (const f of datos.negocios.features) {
    const lista = porEtiqueta.get(f.properties.etiqueta) ?? [];
    lista.push(f.geometry.coordinates as [number, number]);
    porEtiqueta.set(f.properties.etiqueta, lista);
  }
  const evaluar = (perfil: Perfil, zonas: Zona[]): ResultadoEvaluador[] => {
    const conteo = config.leer(perfil);
    if (!conteo || conteo.etiquetas.length === 0) {
      const evidencia: Evidencia = {
        dato: `${config.nombre}: el análisis del negocio no los definió, puntaje neutro`,
        valor: "sin dato",
        fuente: { ...datos.fuente, detalle: `Sin etiquetas OSM elegidas; puntaje neutro ${PUNTAJE_NEUTRO_COMPETENCIA}` },
      };
      return zonas.map((zona) => ({
        zona: zona.id,
        dimension: config.dimension,
        puntaje: PUNTAJE_NEUTRO_COMPETENCIA,
        evidencia: [evidencia],
        fuente: [datos.fuente],
      }));
    }
    const { etiquetas, radioM, sentido } = conteo;
    const puntos = etiquetas.flatMap((e) => porEtiqueta.get(e) ?? []);
    const indice = crearIndice(puntos, (p) => p);
    const conteos = zonas.map((zona) => contarEnRadio(indice.cercanos(zona.centroide, radioM), zona.centroide, radioM));
    const med = mediana(conteos);
    const fuenteConteo: Fuente = {
      ...datos.fuente,
      detalle: `${etiquetas.join(" | ")} a ${radioM} m o menos del centroide de la zona; ${datos.fuente.detalle ?? ""}`.trim(),
    };
    const fuenteComparacion: Fuente = {
      ...datos.fuente,
      detalle: `Mediana entre las ${zonas.length} zonas analizadas; el puntaje es el percentil ${sentido === "evitar" ? "inverso " : ""}del conteo`,
    };
    return zonas.map((zona, i) => {
      const inverso = puntajePorPercentil(conteos[i], conteos);
      return {
        zona: zona.id,
        dimension: config.dimension,
        puntaje: sentido === "evitar" || zonas.length <= 1 ? inverso : 100 - inverso,
        evidencia: [
          { dato: `${config.nombre} a ${radioM} m`, valor: conteos[i], unidad: "locales", fuente: fuenteConteo },
          { dato: `Mediana de ${config.nombre.toLowerCase()} a ${radioM} m en las zonas analizadas`, valor: med, unidad: "locales", fuente: fuenteComparacion },
        ],
        fuente: [datos.fuente],
      };
    });
  };
  return evaluar satisfies Evaluador;
}

/**
 * Evaluador de Competencia (factor "competencia"): negocios del mismo rubro según
 * `perfil.factores.parametros.competencia`. Con sentido "evitar", menos competidores es mejor;
 * con "agrupar" (rubros que se benefician de estar juntos), más es mejor.
 */
export function crearEvaluadorCompetencia(datos: DatosNegocios) {
  return crearEvaluadorConteo(datos, {
    dimension: "competencia",
    nombre: "Competidores",
    leer: (perfil) => perfil.factores?.parametros.competencia,
  });
}

/** Evaluador de Competencia con data/osm/negocios.json. */
export const evaluarCompetencia: Evaluador = crearEvaluadorCompetencia(datosNegocios);
