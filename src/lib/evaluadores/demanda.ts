import { distance } from "@turf/turf";
import datos from "../../../data/demanda-ine.json";
import { zonasProvidencia } from "../zonas";
import type { Evaluador, Evidencia, Fuente, Perfil, ResultadoEvaluador, Zona } from "../types";
import { parsearDemandaIne, type DemandaIne, type VariableCenso } from "./demanda-esquema";

/**
 * Público objetivo (Perfil.publicoObjetivo) → variables del Censo 2024 (tramos de edad del INE) cuya suma lo representa.
 * Solo variables de residentes: el censo no mide población flotante, así que públicos
 * como "trabajadores_oficina" no tienen mapeo y quedan neutros.
 */
export const MAPEO_PUBLICOS: Record<string, readonly VariableCenso[]> = {
  familias_jovenes: ["personas_0_5"],
  ninos: ["personas_0_5", "personas_6_13"],
  escolares: ["personas_6_13", "personas_14_17"],
  adolescentes: ["personas_14_17"],
  jovenes: ["personas_18_24"],
  estudiantes: ["personas_18_24"],
  adultos_jovenes: ["personas_25_44"],
  adultos: ["personas_25_44", "personas_45_59"],
  adultos_mayores: ["personas_60_mas"],
  residentes: ["personas_total"],
};

/**
 * Puntaje de demanda (0-100), sobre la tabla que recibe (`evaluarDemanda` le pasa la de vecindario
 * a 400 m, ver `agregarVecindario`).
 * - Por público: min-max de la suma de sus variables entre todas las zonas de la comuna
 *   presentes en data/demanda-ine.json: 0 = la zona con menos, 100 = la zona con más.
 * - Si todas las zonas tienen el mismo valor, o el público no tiene mapeo, o la zona o la
 *   variable no tienen datos: 50 (neutro), anotado en la evidencia.
 * - Puntaje de la zona: promedio simple de los públicos del perfil (50 si no hay públicos).
 */
export const PUNTAJE_NEUTRO_DEMANDA = 50;

function fuenteDe(tabla: DemandaIne, detalle: string): Fuente {
  return { ...tabla.fuente, detalle };
}

function sufijo(tabla: DemandaIne): string {
  return tabla.datoDeEjemplo ? " (dato de ejemplo)" : "";
}

interface EvaluacionPublico {
  puntaje: number;
  evidencia: Evidencia;
}

function evaluarPublico(tabla: DemandaIne, publico: string, zonaId: string): EvaluacionPublico {
  const neutro = (dato: string, detalle: string): EvaluacionPublico => ({
    puntaje: PUNTAJE_NEUTRO_DEMANDA,
    evidencia: { dato: dato + sufijo(tabla), valor: "sin dato", fuente: fuenteDe(tabla, `${detalle}; puntaje neutro ${PUNTAJE_NEUTRO_DEMANDA}`) },
  });
  const codigos = Object.hasOwn(MAPEO_PUBLICOS, publico) ? MAPEO_PUBLICOS[publico] : undefined;
  if (!codigos) return neutro(`Público "${publico}" sin variable del censo asociada`, "Sin mapeo a variables del censo");
  const variables = codigos.map((c) => tabla.variables.find((v) => v.codigo === c));
  if (variables.some((v) => v === undefined)) {
    return neutro(`Público "${publico}": la variable ${codigos.join(" + ")} no está en los datos del censo`, "Variable no cargada");
  }
  const vars = variables as NonNullable<(typeof variables)[number]>[];
  const nombre = vars.map((v) => v.nombre).join(" + ");
  const detalle = vars.map((v) => v.detalle ?? v.codigo).join(" + ");
  const suma = (valores: Record<string, number>) =>
    codigos.every((c) => Object.hasOwn(valores, c)) ? codigos.reduce((s, c) => s + valores[c], 0) : undefined;
  const sumas = tabla.zonas.map((z) => suma(z.valores)).filter((s): s is number => s !== undefined);
  const propia = tabla.zonas.find((z) => z.zona === zonaId);
  const valor = propia ? suma(propia.valores) : undefined;
  if (valor === undefined) return neutro(`${nombre}: sin datos para la zona`, detalle);
  const min = Math.min(...sumas);
  const max = Math.max(...sumas);
  const puntaje = max === min ? PUNTAJE_NEUTRO_DEMANDA : Math.round(((valor - min) / (max - min)) * 100);
  return {
    puntaje,
    evidencia: {
      dato: nombre + sufijo(tabla),
      valor,
      unidad: vars[0].unidad,
      fuente: fuenteDe(tabla, `${detalle}; mín. ${min} y máx. ${max} en ${tabla.comuna}`),
    },
  };
}

/** Públicos que mide Demanda: los del factor elegido por el análisis o, si no hay, los del perfil. */
export function publicosDemanda(perfil: Perfil): string[] {
  return [...new Set(perfil.factores?.parametros.demanda?.publicos ?? perfil.publicoObjetivo)];
}

export function crearEvaluadorDemanda(tabla: DemandaIne) {
  const evaluar = (perfil: Perfil, zonas: Zona[]): ResultadoEvaluador[] =>
    zonas.map((zona) => {
      const publicos = publicosDemanda(perfil);
      const evaluaciones = publicos.length
        ? publicos.map((p) => evaluarPublico(tabla, p, zona.id))
        : [{
            puntaje: PUNTAJE_NEUTRO_DEMANDA,
            evidencia: {
              dato: "El perfil no indica público objetivo" + sufijo(tabla),
              valor: "sin dato",
              fuente: fuenteDe(tabla, `Sin público objetivo; puntaje neutro ${PUNTAJE_NEUTRO_DEMANDA}`),
            },
          }];
      const puntaje = Math.round(evaluaciones.reduce((s, e) => s + e.puntaje, 0) / evaluaciones.length);
      return {
        zona: zona.id,
        dimension: "demanda",
        puntaje,
        evidencia: evaluaciones.map((e) => e.evidencia),
        fuente: [tabla.fuente],
      };
    });
  return evaluar satisfies Evaluador;
}

/** Radio del vecindario de Demanda si el análisis no elige otro: unos 5 minutos a pie. */
export const RADIO_DEMANDA_M = 400;

const METROS_POR_GRADO_CONSERVADOR = 110_000;

/**
 * Tabla de vecindario: cada zona pasa a valer la suma de las zonas de la tabla cuyo centroide está
 * a `radioM` o menos del suyo (ella incluida). Así Demanda mide «cuánta gente del público vive a
 * pasos» y no depende del tamaño del trozo de manzana (de 17 m² a 1 km²). Las zonas sin centroide
 * conocido quedan fuera. El nombre y el detalle de cada variable dicen el radio, y la evidencia lo
 * hereda.
 */
export function agregarVecindario(
  tabla: DemandaIne,
  centroides: ReadonlyMap<string, [number, number]>,
  radioM = RADIO_DEMANDA_M,
): DemandaIne {
  const ubicadas = tabla.zonas.flatMap((z) => {
    const c = centroides.get(z.zona);
    return c ? [{ ...z, c }] : [];
  });
  const zonas = ubicadas.map(({ zona, c }) => {
    const dLat = radioM / METROS_POR_GRADO_CONSERVADOR;
    const dLng = radioM / (METROS_POR_GRADO_CONSERVADOR * Math.cos((c[1] * Math.PI) / 180));
    const valores: Record<string, number> = {};
    for (const vecina of ubicadas) {
      if (Math.abs(vecina.c[0] - c[0]) > dLng || Math.abs(vecina.c[1] - c[1]) > dLat) continue;
      if (distance(c, vecina.c, { units: "meters" }) > radioM) continue;
      for (const [codigo, valor] of Object.entries(vecina.valores)) valores[codigo] = (valores[codigo] ?? 0) + valor;
    }
    // La población de cada manzana se reparte por superficie entre sus trozos: se redondea a personas enteras.
    for (const codigo of Object.keys(valores)) valores[codigo] = Math.round(valores[codigo]);
    return { zona, valores };
  });
  const enRadio = `suma de las zonas con centroide a ${radioM} m o menos del centroide de la zona`;
  return {
    ...tabla,
    variables: tabla.variables.map((v) => ({
      ...v,
      nombre: `${v.nombre} a ${radioM} m o menos`,
      detalle: v.detalle ? `${v.detalle}; ${enRadio}` : enRadio,
    })),
    zonas,
  };
}

export const tablaDemanda = parsearDemandaIne(datos);

const porRadio = new Map<number, Evaluador>();

/**
 * Evaluador de Demanda con el Censo 2024 de Providencia agregado al radio del factor
 * (`perfil.factores.parametros.demanda.radioM`, 400 m si no viene). Los centroides salen de
 * data/zonas.geojson; la tabla de vecindario se arma una vez por radio.
 */
export const evaluarDemanda: Evaluador = (perfil, zonas) => {
  const radioM = perfil.factores?.parametros.demanda?.radioM ?? RADIO_DEMANDA_M;
  let evaluar = porRadio.get(radioM);
  if (!evaluar) {
    evaluar = crearEvaluadorDemanda(
      agregarVecindario(tablaDemanda, new Map(zonasProvidencia().map((z) => [z.id, z.centroide])), radioM),
    );
    porRadio.set(radioM, evaluar);
  }
  return evaluar(perfil, zonas);
};
