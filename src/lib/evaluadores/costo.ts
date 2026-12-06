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

  return (perfil: Perfil, zona: Zona): ResultadoEvaluador | undefined => {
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

    let puntaje = precio;
    const presupuesto = perfil.presupuestoArriendoMensualCLP;
    if (presupuesto !== undefined && presupuesto > 0) {
      const superficie = perfil.superficieMinM2 ?? datos.superficieReferenciaM2;
      if (datos.tipo === "arriendo" && superficie !== undefined && superficie > 0) {
        const estimado = Math.round(v * superficie);
        const calce = estimado <= presupuesto ? 100 : Math.max(0, Math.round(100 * (2 - estimado / presupuesto)));
        puntaje = Math.round(0.5 * precio + 0.5 * calce);
        evidencia.push({
          dato: `Arriendo mensual estimado para ${superficie} m² frente al presupuesto de ${clp.format(presupuesto)} CLP${sufijo}`,
          valor: estimado,
          unidad: "CLP/mes",
          fuente: fuente(`Mediana por m² × ${superficie} m²; calce con el presupuesto ${calce}/100`),
        });
      } else {
        evidencia.push({
          dato: "El presupuesto de arriendo no se compara con esta referencia",
          valor: "sin dato",
          fuente: fuente(
            datos.tipo === "avaluo"
              ? "El avalúo fiscal por m² no es un arriendo mensual; solo cuenta el costo relativo"
              : "Falta la superficie para estimar el arriendo",
          ),
        });
      }
    }

    return {
      zona: zona.id,
      dimension: "costo",
      puntaje: Math.min(100, Math.max(0, puntaje)),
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
 * 2. Sin referencias en ningún set: puntaje neutro 50 y evidencia «sin dato». No se interpola ni se inventa
 *    un costo; 50 deja la dimensión sin efecto en el orden relativo del ranking.
 * 3. Puntaje por precio = 100 · (máx − v) / (máx − mín), con mín y máx de todos los puntos
 *    de la comuna (no solo de las zonas evaluadas, para que el puntaje de una zona no dependa
 *    de qué otras zonas se pidan). Más barato → más puntaje. Si máx = mín: 50.
 * 4. Calce con el presupuesto, solo si `datos.tipo` es "arriendo" y el Perfil trae
 *    `presupuestoArriendoMensualCLP`: arriendo estimado = v · superficie, con superficie =
 *    `perfil.superficieMinM2` o, si no viene, `datos.superficieReferenciaM2` (mediana de los
 *    avisos). Calce = 100 si el estimado cabe en el presupuesto; si lo excede, baja en línea
 *    recta hasta 0 cuando el estimado llega al doble del presupuesto. Puntaje final =
 *    0,5 · precio + 0,5 · calce.
 *    Con `tipo` "avaluo" (SII) no hay calce: el avalúo fiscal por m² de terreno no es un
 *    arriendo mensual, así que solo cuenta el precio relativo y la evidencia lo dice.
 *
 * Si `datos.datoDeEjemplo` es true (precios de los avisos), cada evidencia lo indica.
 */
export function crearEvaluadorCosto(fuentes: DatosCosto | DatosCosto[], radioM = RADIO_VECINDAD_M): Evaluador {
  const lista = Array.isArray(fuentes) ? fuentes : [fuentes];
  const evaluadores = lista.map((datos) => evaluarConDatos(datos, radioM));

  return (perfil: Perfil, zonas: Zona[]): ResultadoEvaluador[] =>
    zonas.map((zona) => {
      for (const evaluar of evaluadores) {
        const resultado = evaluar(perfil, zona);
        if (resultado) return resultado;
      }
      return {
        zona: zona.id,
        dimension: "costo",
        puntaje: PUNTAJE_NEUTRO,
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
