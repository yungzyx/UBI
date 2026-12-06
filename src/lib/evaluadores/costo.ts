import * as turf from "@turf/turf";
import referencias from "../../../data/costo/referencias.json";
import referenciasAvisos from "../../../data/costo/referencias-avisos.json";
import type { Evaluador, Evidencia, Fuente, Perfil, ResultadoEvaluador, Zona } from "../types";

/**
 * Punto con un costo de referencia por m²: un aviso del marketplace (arriendo mensual) o un
 * rol del SII leído vía Croma (valor unitario del área homogénea de terreno).
 */
export interface PuntoCosto {
  id: string;
  coordenadas: [number, number];
  valorM2: number;
  detalle?: string;
}

/** Contenido de data/costo/referencias.json, generado por scripts/datos/costo.ts. */
export interface DatosCosto {
  tipo: "arriendo" | "avaluo";
  descripcion: string;
  unidad: string;
  datoDeEjemplo: boolean;
  fuente: Fuente;
  superficieReferenciaM2?: number;
  puntos: PuntoCosto[];
}

export const PUNTAJE_NEUTRO = 50;
export const RADIO_VECINDAD_M = 400;

const clp = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });

function mediana(valores: number[]): number {
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

function puntosDeZona(zona: Zona, puntos: PuntoCosto[], radioM: number): PuntoCosto[] {
  const centro = turf.point(zona.centroide);
  return puntos.filter((p) => {
    const punto = turf.point(p.coordenadas);
    return (
      turf.booleanPointInPolygon(punto, zona.geometria) ||
      turf.distance(centro, punto, { units: "meters" }) <= radioM
    );
  });
}

function evaluarConDatos(datos: DatosCosto, radioM: number) {
  const valores = datos.puntos.map((p) => p.valorM2);
  const min = valores.length ? Math.min(...valores) : 0;
  const max = valores.length ? Math.max(...valores) : 0;
  const sufijo = datos.datoDeEjemplo ? " (dato de ejemplo)" : "";
  const fuente = (detalle: string): Fuente => ({
    ...datos.fuente,
    detalle: datos.fuente.detalle ? `${datos.fuente.detalle}; ${detalle}` : detalle,
  });

  return (zona: Zona): ResultadoEvaluador | undefined => {
    const propios = puntosDeZona(zona, datos.puntos, radioM);
    if (propios.length === 0) return undefined;

    const v = mediana(propios.map((p) => p.valorM2));
    const precio = max === min ? PUNTAJE_NEUTRO : Math.round((100 * (max - v)) / (max - min));
    const evidencia: Evidencia[] = [
      {
        dato: `${datos.descripcion}, mediana de ${propios.length} referencia(s) a menos de ${radioM} m${sufijo}`,
        valor: Math.round(v),
        unidad: datos.unidad,
        fuente: fuente(
          `Rango en la comuna: ${clp.format(min)} a ${clp.format(max)} ${datos.unidad}; referencias: ${propios.map((p) => p.id).join(", ")}`,
        ),
      },
    ];

    return {
      zona: zona.id,
      dimension: "costo",
      puntaje: Math.min(100, Math.max(0, precio)),
      evidencia,
      fuente: [datos.fuente],
    };
  };
}

/**
 * Crea el evaluador de Costo sobre uno o más sets de referencias de costo por m², en orden de
 * prioridad: cada zona se puntúa con el primer set que tenga referencias cerca de ella, dentro
 * del rango de ese mismo set (un avalúo y un arriendo no se mezclan en una misma mediana).
 *
 * Fórmula, por zona:
 * 1. Referencias de la zona: los puntos dentro de su geometría o a menos de `radioM`
 *    (400 m por defecto) de su centroide. Valor de la zona `v` = mediana de su `valorM2`.
 * 2. Sin referencias en ningún set: puntaje neutro 50, `sinDato: true` y evidencia «sin dato». No se
 *    interpola ni se inventa un costo; con `sinDato` el motor le da percentil 50, así la dimensión
 *    queda sin efecto en el orden relativo del ranking.
 * 3. Puntaje por precio = 100 · (máx − v) / (máx − mín), con mín y máx de todos los puntos
 *    de la comuna (no solo de las zonas evaluadas, para que el puntaje de una zona no dependa
 *    de qué otras zonas se pidan). Más barato → más puntaje. Si máx = mín: 50.
 * 4. El presupuesto del Perfil no entra al puntaje: aquí no hay un arriendo real por zona (el
 *    avalúo del SII es valor de terreno), así que Costo mide solo el nivel de precio relativo. El
 *    presupuesto se aplica en el marketplace, donde cada aviso tiene su precio (`calce`).
 *
 * Si `datos.datoDeEjemplo` es true (precios de los avisos), cada evidencia lo indica.
 */
export function crearEvaluadorCosto(fuentes: DatosCosto | DatosCosto[], radioM = RADIO_VECINDAD_M): Evaluador {
  const lista = Array.isArray(fuentes) ? fuentes : [fuentes];
  const evaluadores = lista.map((datos) => evaluarConDatos(datos, radioM));

  return (_perfil: Perfil, zonas: Zona[]): ResultadoEvaluador[] =>
    zonas.map((zona) => {
      for (const evaluar of evaluadores) {
        const resultado = evaluar(zona);
        if (resultado) return resultado;
      }
      return {
        zona: zona.id,
        dimension: "costo",
        puntaje: PUNTAJE_NEUTRO,
        sinDato: true,
        evidencia: lista.map((datos) => ({
          dato: `${datos.descripcion}: sin referencias a menos de ${radioM} m${datos.datoDeEjemplo ? " (dato de ejemplo)" : ""}`,
          valor: "sin dato",
          fuente: {
            ...datos.fuente,
            detalle: `${datos.fuente.detalle ? `${datos.fuente.detalle}; ` : ""}Sin referencias cercanas; puntaje neutro ${PUNTAJE_NEUTRO}`,
          },
        })),
        fuente: lista.map((datos) => datos.fuente),
      };
    });
}

export const datosCosto = referencias as DatosCosto;
export const datosCostoAvisos = referenciasAvisos as DatosCosto;

/**
 * Evaluador de Costo: SII vía Croma (data/costo/referencias.json) como fuente principal y los
 * avisos (data/costo/referencias-avisos.json, dato de ejemplo) de respaldo para las zonas sin roles
 * del SII cerca.
 */
export const evaluarCosto: Evaluador = crearEvaluadorCosto([datosCosto, datosCostoAvisos]);
