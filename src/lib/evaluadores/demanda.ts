import datos from "../../../data/demanda-ine.json";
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
 * Puntaje de demanda (0-100).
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

export function crearEvaluadorDemanda(tabla: DemandaIne) {
  const evaluar = (perfil: Perfil, zonas: Zona[]): ResultadoEvaluador[] =>
    zonas.map((zona) => {
      const publicos = [...new Set(perfil.publicoObjetivo)];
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

export const tablaDemanda = parsearDemandaIne(datos);
export const evaluarDemanda = crearEvaluadorDemanda(tablaDemanda);
