import { COMUNAS_UBI, COMUNA_POR_DEFECTO, comunaDeZona, type ComunaUBI } from "@/lib/comunas";
import { ETIQUETA_FACTOR, FACTORES } from "@/lib/factores";
import type { ComparacionPreferencia, FactorId, ZonaRankeada } from "@/lib/types";
import { elegirTop, type RankingMotor } from "./index";

const TAMANO_TOP = 3;

export interface ResultadoPreferencia {
  ranking: RankingMotor;
  comparacion?: ComparacionPreferencia;
  /** Comunas cuyas zonas viajan a la UI para el mapa (la mostrada primero). */
  comunasVisibles: ComunaUBI[];
}

const redondear = (x: number) => Math.round(x * 10) / 10;
const nombre = (c: ComunaUBI) => COMUNAS_UBI[c]?.nombre ?? c;
const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * La preferencia del usuario manda en el top (decisión del equipo, dom 6 dic). El ranking llega
 * calculado sobre todas las comunas analizadas, así los percentiles son comparables entre comunas:
 * - Sin preferencia: el top es el global y se muestra la comuna de la #1.
 * - Con preferencia: top, todas y descartadas se filtran a esa comuna y `posicionSinFiltro` se
 *   recalcula entre sus permitidas. Si la mejor zona permitida global queda fuera, se arma la
 *   comparación (motor − preferencia) en los factores con peso > 0.
 */
export function aplicarPreferencia(
  ranking: RankingMotor,
  preferencia: ComunaUBI | undefined,
  pesos: Record<FactorId, number>,
  /** Centroide de cada zona, para que el top de la comuna pedida no repita la misma esquina. */
  centroDe: (id: string) => [number, number] | undefined = () => undefined,
): ResultadoPreferencia {
  const mejorGlobal = ranking.todas.find((z) => z.normativa.permitido === true);
  if (!preferencia) {
    return { ranking, comunasVisibles: [mejorGlobal ? comunaDeZona(mejorGlobal.zona) : COMUNA_POR_DEFECTO] };
  }

  const enPreferencia = (id: string) => comunaDeZona(id) === preferencia;
  const todas = ranking.todas.filter((z) => enPreferencia(z.zona));
  const permitidas = todas.filter((z) => z.normativa.permitido === true);
  const descartadas = ranking.descartadas
    .filter((d) => enPreferencia(d.zona))
    .map((d) => ({ ...d, posicionSinFiltro: permitidas.filter((p) => p.puntajeFinal > d.puntajeSinFiltro).length + 1 }));
  const filtrado: RankingMotor = { top: elegirTop(permitidas, centroDe, TAMANO_TOP), todas, descartadas };

  if (!mejorGlobal || enPreferencia(mejorGlobal.zona)) return { ranking: filtrado, comunasVisibles: [preferencia] };

  const comunaMotor = comunaDeZona(mejorGlobal.zona);
  const mejorPreferencia = permitidas[0];
  return {
    ranking: filtrado,
    comparacion: comparar(preferencia, mejorPreferencia, comunaMotor, mejorGlobal, pesos),
    comunasVisibles: [preferencia, comunaMotor],
  };
}

function comparar(
  preferencia: ComunaUBI,
  mejorPreferencia: ZonaRankeada | undefined,
  comunaMotor: ComunaUBI,
  mejorMotor: ZonaRankeada,
  pesos: Record<FactorId, number>,
): ComparacionPreferencia {
  const porFactor: Partial<Record<FactorId, number>> = {};
  if (mejorPreferencia) {
    for (const f of FACTORES) {
      if (!(pesos[f] > 0)) continue;
      porFactor[f] = redondear(mejorMotor.puntajes[f] - mejorPreferencia.puntajes[f]);
    }
  }
  const diferencia = redondear(mejorMotor.puntajeFinal - (mejorPreferencia?.puntajeFinal ?? 0));
  return {
    preferencia: { comunas: [preferencia], ...(mejorPreferencia ? { mejor: mejorPreferencia } : {}) },
    motor: { comuna: comunaMotor, mejor: mejorMotor },
    diferencia: { puntajeFinal: diferencia, porFactor },
    frase: frase(preferencia, mejorPreferencia, comunaMotor, mejorMotor, diferencia, porFactor),
  };
}

/** Número con coma decimal, como el resto de la interfaz (9,4). */
const decimal = (n: number) => n.toLocaleString("es-CL", { maximumFractionDigits: 1 });

function frase(
  preferencia: ComunaUBI,
  mejorPreferencia: ZonaRankeada | undefined,
  comunaMotor: ComunaUBI,
  mejorMotor: ZonaRankeada,
  diferencia: number,
  porFactor: Partial<Record<FactorId, number>>,
): string {
  if (!mejorPreferencia) {
    return `En ${nombre(preferencia)} no encontramos zonas donde tu negocio esté permitido; la mejor opción del análisis está en ${nombre(comunaMotor)}, con ${mejorMotor.puntajeFinal} puntos.`;
  }
  const ganancias = (Object.entries(porFactor) as [FactorId, number][])
    .filter(([, d]) => d > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([f, d]) => `${minuscula(ETIQUETA_FACTOR[f])} (+${decimal(d)})`);
  const base = `Si consideras ${nombre(comunaMotor)}, ganarías ${decimal(diferencia)} puntos`;
  return ganancias.length ? `${base}, sobre todo en ${ganancias.join(" y ")}.` : `${base}.`;
}
