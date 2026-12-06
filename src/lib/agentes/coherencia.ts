/**
 * Revisión de coherencia del perfil, con código, antes del motor (AGENTS.md §4, guardrails de entrada).
 * El Intérprete puede devolver cifras imposibles o una comuna y un lugar que no calzan; el motor
 * nunca debe recibir eso. Regla: solo se pregunta por lo que dijo el mensaje actual. Lo incoherente
 * que viene de un mensaje anterior se descarta y manda lo más reciente, así una respuesta del
 * usuario siempre destraba la búsqueda y nunca se repite la misma pregunta.
 */
import { COMUNAS_UBI, esComunaVerificada, type ComunaUBI } from "@/lib/comunas";
import type { PerfilConUbicacion } from "@/lib/motor";
import { extraerCifras } from "./interprete";
import { LUGARES, resolverComuna, resolverUbicacion } from "./lugares";
import { preguntaDe, type PreguntaUBI, type VeredictoSeguridad } from "./seguridad";

/** Arriendo mensual creíble para un local comercial (CLP). Fuera de esto, el número no entra al motor. */
export const RANGO_PRESUPUESTO_CLP = { min: 100_000, max: 100_000_000 } as const;
/** Superficie creíble de un local (m²), desde un quiosco hasta un supermercado grande. */
export const RANGO_SUPERFICIE_M2 = { min: 4, max: 20_000 } as const;

export interface RevisionCoherencia {
  perfil: PerfilConUbicacion;
  pregunta?: PreguntaUBI;
  /** Qué se corrigió sin preguntar, para el log. */
  ajustes: string[];
}

const fueraDe = (v: number, r: { min: number; max: number }) => v < r.min || v > r.max;
const clp = (v: number) => `$${Math.round(v).toLocaleString("es-CL")}`;
const nombreComuna = (c: string) => COMUNAS_UBI[c as ComunaUBI]?.nombre ?? c;

export function revisarCoherencia(perfil: PerfilConUbicacion, textoActual: string): RevisionCoherencia {
  const copia: PerfilConUbicacion = { ...perfil };
  const ajustes: string[] = [];
  const actual = extraerCifras(textoActual);

  const presupuesto = copia.presupuestoArriendoMensualCLP;
  if (presupuesto !== undefined && fueraDe(presupuesto, RANGO_PRESUPUESTO_CLP)) {
    if (actual.presupuesto === presupuesto) {
      return {
        perfil,
        ajustes,
        pregunta: {
          mensaje: `Un arriendo de ${clp(presupuesto)} al mes parece fuera de rango para un local. ¿Cuánto puedes pagar de arriendo al mes?`,
          sugerencias: ["Hasta $800.000", "Hasta $1.500.000", "Hasta $3.000.000", "Aún no lo sé"],
        },
      };
    }
    delete copia.presupuestoArriendoMensualCLP;
    ajustes.push("presupuesto fuera de rango de un mensaje anterior");
  }

  const superficie = copia.superficieMinM2;
  if (superficie !== undefined && fueraDe(superficie, RANGO_SUPERFICIE_M2)) {
    if (actual.superficie === superficie) {
      return {
        perfil,
        ajustes,
        pregunta: {
          mensaje: `Un local de ${superficie.toLocaleString("es-CL")} m² parece fuera de rango. ¿Cuántos m² necesitas?`,
          sugerencias: ["Unos 30 m²", "Unos 80 m²", "Unos 150 m²", "Aún no lo sé"],
        },
      };
    }
    delete copia.superficieMinM2;
    ajustes.push("superficie fuera de rango de un mensaje anterior");
  }

  // Comuna y lugar de referencia en comunas distintas («en Ñuñoa, cerca del Metro Manuel Montt»).
  const lugar = copia.ubicacion ? LUGARES.find((l) => l.nombre === copia.ubicacion?.referencia) : undefined;
  if (lugar?.comuna && copia.comuna && lugar.comuna !== copia.comuna) {
    const comunaEnTexto = resolverComuna(textoActual);
    const lugarEnTexto = resolverUbicacion(textoActual)?.referencia === lugar.nombre;
    if (comunaEnTexto === copia.comuna && lugarEnTexto) {
      return {
        perfil,
        ajustes,
        pregunta: {
          mensaje: `${lugar.nombre} está en ${nombreComuna(lugar.comuna)}, no en ${nombreComuna(copia.comuna)}. ¿Dónde quieres buscar?`,
          sugerencias: [`Cerca de ${lugar.nombre}`, `En ${nombreComuna(copia.comuna)}`],
        },
      };
    }
    if (comunaEnTexto === copia.comuna) {
      // El mensaje más reciente eligió la comuna: el lugar de antes queda fuera.
      delete copia.ubicacion;
      ajustes.push(`ubicación ${lugar.nombre} descartada: el último mensaje pide ${copia.comuna}`);
    } else {
      // El lugar manda (con ubicación se analiza su radio): la comuna se alinea con él.
      copia.comuna = lugar.comuna as ComunaUBI;
      ajustes.push(`comuna alineada con ${lugar.nombre}`);
    }
  }

  // Comunas sin normativa verificada: el mapa las muestra, pero UBI no busca ahí.
  const lugarFinal = copia.ubicacion ? LUGARES.find((l) => l.nombre === copia.ubicacion?.referencia) : undefined;
  if (lugarFinal?.comuna && !esComunaVerificada(lugarFinal.comuna)) {
    if (resolverUbicacion(textoActual)?.referencia === lugarFinal.nombre) {
      return { perfil, ajustes, pregunta: preguntaSinVerificar(`${lugarFinal.nombre} está en ${nombreComuna(lugarFinal.comuna)}`) };
    }
    delete copia.ubicacion;
    ajustes.push(`ubicación ${lugarFinal.nombre} descartada: ${lugarFinal.comuna} no tiene normativa verificada`);
  }
  if (copia.comuna && !esComunaVerificada(copia.comuna)) {
    if (resolverComuna(textoActual) === copia.comuna) {
      return { perfil, ajustes, pregunta: preguntaSinVerificar(nombreComuna(copia.comuna)) };
    }
    ajustes.push(`comuna ${copia.comuna} descartada: no tiene normativa verificada`);
    delete copia.comuna;
  }

  return { perfil: copia, ajustes };
}

/** «Puente Alto todavía no…» + la pregunta de cobertura con las comunas donde UBI sí busca. */
function preguntaSinVerificar(sujeto: string): PreguntaUBI {
  const cobertura = preguntaDe("fuera_de_cobertura")!;
  return {
    mensaje: `${sujeto}, y esa comuna todavía no tiene su Plan Regulador verificado en UBI. ${cobertura.mensaje}`,
    sugerencias: cobertura.sugerencias,
  };
}

/**
 * La lanza `analizar` cuando UBI necesita preguntar antes de buscar: el Guardián (no sabe qué negocio
 * es, comuna sin datos, varios negocios) o la revisión de coherencia. No es un bloqueo ni un error:
 * el endpoint responde la pregunta y nunca sirve el plan B.
 */
export class PreguntaAnalisis extends Error {
  constructor(
    readonly pregunta: PreguntaUBI,
    readonly origen: "guardian" | "coherencia",
    readonly veredicto?: VeredictoSeguridad,
  ) {
    super(`UBI pregunta antes de buscar (${origen})`);
    this.name = "PreguntaAnalisis";
  }
}
