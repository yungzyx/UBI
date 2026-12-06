import type {
  FactorId,
  Perfil,
  ResultadoEvaluador,
  ResultadoNormativa,
  Zona,
  ZonaDescartada,
  ZonaRankeada,
} from "@/lib/types";
import { evaluadores, evaluarZonas, type RegistroEvaluadores } from "./registro";
import { distanciaM, zonasEnRadio, type PerfilConUbicacion } from "./ubicacion";
import { FACTORES } from "@/lib/factores";

/** Nombre anterior de `FACTORES`. */
export const DIMENSIONES_PONDERADAS = FACTORES;

export const TAMANO_TOP = 3;
export const TAMANO_FINALISTAS = 8;
/** Distancia mínima entre las zonas del top: dos trozos de la misma esquina no son dos opciones. */
export const SEPARACION_TOP_M = 500;

export const RAZON_SIN_NORMATIVA =
  "No hay evaluación normativa para esta zona: no se puede afirmar que el giro esté permitido. Confirmar con la DOM.";

export interface RankingMotor {
  top: ZonaRankeada[];
  todas: ZonaRankeada[];
  descartadas: ZonaDescartada[];
}

/**
 * Normaliza los pesos del perfil para que sumen 1.
 * - Pesos negativos, NaN o infinitos cuentan como 0.
 * - Peso 0 = el factor no aplica. Si ningún peso es positivo, se reparte en partes iguales entre todos.
 */
export function normalizarPesos(
  pesos: Partial<Record<FactorId, number>>,
): Record<FactorId, number> {
  const limpios = Object.fromEntries(
    FACTORES.map((d) => {
      const peso = pesos[d];
      return [d, typeof peso === "number" && Number.isFinite(peso) && peso > 0 ? peso : 0];
    }),
  ) as Record<FactorId, number>;
  const suma = FACTORES.reduce((acc, d) => acc + limpios[d], 0);
  if (suma === 0) {
    const igual = 1 / FACTORES.length;
    return Object.fromEntries(FACTORES.map((d) => [d, igual])) as Record<
      FactorId,
      number
    >;
  }
  return Object.fromEntries(FACTORES.map((d) => [d, limpios[d] / suma])) as Record<
    FactorId,
    number
  >;
}

/**
 * Suma ponderada 0-100, redondeada a 1 decimal.
 * Dimensión faltante: si una zona no trae puntaje para una dimensión, esa dimensión
 * no entra al cálculo y su peso se reparte proporcionalmente entre las dimensiones
 * presentes (se renormaliza sobre las presentes). Así cortar una dimensión completa
 * (ej. Accesibilidad) no castiga a ninguna zona. Si no queda ninguna dimensión con
 * peso positivo, el puntaje es 0.
 */
export function sumaPonderada(
  puntajes: Partial<Record<FactorId, number>>,
  pesos: Record<FactorId, number>,
): number {
  let pesoPresente = 0;
  let acumulado = 0;
  for (const d of FACTORES) {
    const puntaje = puntajes[d];
    if (puntaje === undefined) continue;
    pesoPresente += pesos[d];
    acumulado += pesos[d] * puntaje;
  }
  if (pesoPresente === 0) return 0;
  return redondear(acumulado / pesoPresente);
}

export function esResultadoNormativa(r: ResultadoEvaluador): r is ResultadoNormativa {
  const permitido = (r as Partial<ResultadoNormativa>).permitido;
  return r.dimension === "normativa" && (permitido === true || permitido === false || permitido === "ambiguo");
}

/** Percentil que recibe una zona cuyo evaluador no tiene datos (`ResultadoEvaluador.sinDato`). */
export const PERCENTIL_SIN_DATO = 50;

/**
 * Ranking de zonas.
 * - Normativa es filtro duro: permitido === false → `descartadas`, con `puntajeSinFiltro`.
 * - permitido === "ambiguo" sigue en `todas` sin penalización (el mapa la colorea) y su `normativa`
 *   indica derivar a la DOM, pero nunca entra a `top`: solo se recomiendan zonas con permitido === true.
 * - Zona sin resultado normativo válido: se trata como "ambiguo" (nunca se afirma que está permitido).
 * - Puntajes fuera de 0-100 se acotan; puntajes no finitos cuentan como dimensión faltante.
 * - Reescalado: antes de ponderar, el puntaje de cada departamento se convierte en su percentil
 *   entre todas las zonas analizadas en la llamada, descartadas incluidas (`reescalarPorPercentil`).
 *   Así los pesos del Perfil pesan lo que dicen aunque un departamento venga comprimido (ej.
 *   Demanda dentro de un radio). `puntajes` guarda el percentil; `resultados` y su evidencia
 *   guardan el puntaje y los datos crudos de cada evaluador.
 * - Si llegan varios resultados para la misma zona y dimensión, vale el primero.
 * - Solo cuentan los factores con peso > 0; `puntajes` trae 0 en los que no aplican.
 * - Un resultado con `sinDato` no entra al cálculo de percentiles de su factor: la zona recibe
 *   percentil 50 (neutro) y conserva su evidencia «sin dato». Así una zona sin datos no sube ni
 *   baja en el ranking por un valor que nadie midió.
 * - `posicionSinFiltro` de cada descartada: el puesto que habría tenido entre las zonas que sí se
 *   recomiendan (permitido === true) si la norma la permitiera. 1 = habría sido la #1 del top. Es la
 *   única definición: la usan el Explicador, la UI y la secuencia del veto.
 * - `resultados` de cada zona trae solo los factores usados, en el orden de `FACTORES`; la
 *   normativa va aparte en `normativa`.
 * - Resultados de zonas que no están en `zonas` se ignoran.
 * - `todas` va ordenada por puntajeFinal desc; empates: primero permitido sobre ambiguo,
 *   luego id de zona ascendente. `descartadas` va por puntajeSinFiltro desc y luego id.
 * - `top` son las 3 permitidas de mayor fit (puntajeFinal) que están a `SEPARACION_TOP_M` o más entre
 *   sí (ver `elegirTop`). Si hay menos de 3 permitidas, el top queda más corto: no se rellena con
 *   zonas ambiguas.
 */
export function calcularRanking(
  perfil: Perfil,
  zonas: Zona[],
  resultados: ResultadoEvaluador[],
): RankingMotor {
  const pesos = normalizarPesos(perfil.pesos);
  const porZona = new Map<string, ResultadoEvaluador[]>();
  for (const z of zonas) porZona.set(z.id, []);
  for (const r of resultados) porZona.get(r.zona)?.push(r);

  const evaluadas = [...porZona].map(([zona, propios]) => {
    const normativa = propios.find(esResultadoNormativa) ?? normativaFaltante(zona);
    const crudos: Partial<Record<FactorId, number>> = {};
    const sinDato = new Set<FactorId>();
    const usados: ResultadoEvaluador[] = [];
    for (const r of propios) {
      if (r.dimension === "normativa" || !(pesos[r.dimension] > 0)) continue;
      if (crudos[r.dimension] !== undefined || sinDato.has(r.dimension)) continue;
      if (r.sinDato) {
        sinDato.add(r.dimension);
        usados.push(r);
        continue;
      }
      if (typeof r.puntaje !== "number" || !Number.isFinite(r.puntaje)) continue;
      crudos[r.dimension] = acotar(r.puntaje);
      usados.push(r);
    }
    usados.sort(
      (a, b) =>
        FACTORES.indexOf(a.dimension as FactorId) -
        FACTORES.indexOf(b.dimension as FactorId),
    );
    return { zona, normativa, crudos, sinDato, usados };
  });

  const percentiles = Object.fromEntries(
    FACTORES.map((d) => [
      d,
      reescalarPorPercentil(
        new Map(evaluadas.flatMap((e) => (e.crudos[d] === undefined ? [] : [[e.zona, e.crudos[d]] as const]))),
      ),
    ]),
  ) as Record<FactorId, Map<string, number>>;

  const todas: ZonaRankeada[] = [];
  const descartadas: ZonaDescartada[] = [];

  for (const { zona, normativa, sinDato, usados } of evaluadas) {
    const presentes: Partial<Record<FactorId, number>> = {};
    for (const d of FACTORES) {
      const p = sinDato.has(d) ? PERCENTIL_SIN_DATO : percentiles[d].get(zona);
      if (p !== undefined) presentes[d] = p;
    }
    const puntajeFinal = sumaPonderada(presentes, pesos);
    const puntajes = Object.fromEntries(
      FACTORES.map((d) => [d, presentes[d] ?? 0]),
    ) as Record<FactorId, number>;

    if (normativa.permitido === false) {
      descartadas.push({ zona, normativa, puntajeSinFiltro: puntajeFinal, posicionSinFiltro: 0, puntajes });
      continue;
    }
    todas.push({ zona, puntajeFinal, puntajes, normativa, resultados: usados });
  }

  todas.sort(
    (a, b) =>
      b.puntajeFinal - a.puntajeFinal ||
      rangoNormativa(a.normativa) - rangoNormativa(b.normativa) ||
      compararId(a.zona, b.zona),
  );
  descartadas.sort((a, b) => b.puntajeSinFiltro - a.puntajeSinFiltro || compararId(a.zona, b.zona));
  const permitidas = todas.filter((z) => z.normativa.permitido === true).map((z) => z.puntajeFinal);
  for (const d of descartadas) d.posicionSinFiltro = permitidas.filter((p) => p > d.puntajeSinFiltro).length + 1;

  const centros = new Map(zonas.map((z) => [z.id, z.centroide] as const));
  const top = elegirTop(
    todas.filter((z) => z.normativa.permitido === true),
    (id) => centros.get(id),
  );
  return { top, todas, descartadas };
}

/**
 * Percentil 0-100 de cada valor entre todos los valores (más alto → más puntaje), redondeado a 1
 * decimal: 100 × (valores menores + ½ × otros valores iguales) / (N − 1). Los empates comparten
 * puntaje; con un solo valor el puntaje es 50.
 */
export function reescalarPorPercentil(valores: Map<string, number>): Map<string, number> {
  const orden = [...valores.values()].sort((a, b) => a - b);
  const n = orden.length;
  /** Primer índice de `orden` que cumple `cumple` (búsqueda binaria; `cumple` es monótona). */
  const primerIndice = (cumple: (x: number) => boolean) => {
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cumple(orden[m])) hi = m;
      else lo = m + 1;
    }
    return lo;
  };
  const salida = new Map<string, number>();
  for (const [id, v] of valores) {
    if (n <= 1) {
      salida.set(id, 50);
      continue;
    }
    const menores = primerIndice((x) => x >= v);
    const iguales = primerIndice((x) => x > v) - menores;
    salida.set(id, redondear((100 * (menores + (iguales - 1) / 2)) / (n - 1)));
  }
  return salida;
}

/**
 * Top por fit: recorre las permitidas de mayor a menor puntajeFinal y toma cada zona que esté a
 * `separacionM` o más de las ya elegidas, así la #1 es siempre la de mayor fit y las siguientes son
 * las mejores en otro lugar (no otro trozo de la misma esquina). Si no alcanzan, completa con las de
 * mayor fit que quedan. Sale en orden de fit. Una zona sin centroide no se compara.
 */
export function elegirTop(
  permitidas: ZonaRankeada[],
  centroDe: (id: string) => [number, number] | undefined,
  n = TAMANO_TOP,
  separacionM = SEPARACION_TOP_M,
): ZonaRankeada[] {
  const elegidas: ZonaRankeada[] = [];
  for (const z of permitidas) {
    if (elegidas.length === n) break;
    const c = centroDe(z.zona);
    const lejos =
      !c ||
      elegidas.every((e) => {
        const ce = centroDe(e.zona);
        return !ce || distanciaM(c, ce) >= separacionM;
      });
    if (lejos) elegidas.push(z);
  }
  for (const z of permitidas) {
    if (elegidas.length >= n) break;
    if (!elegidas.includes(z)) elegidas.push(z);
  }
  const posicion = new Map(permitidas.map((z, i) => [z, i] as const));
  return elegidas.sort((a, b) => posicion.get(a)! - posicion.get(b)!);
}

/**
 * Finalistas: ids de hasta `n` zonas permitidas: primero el `top` y luego las de mayor fit de `todas`.
 * Es la única definición de la shortlist: la usan la Deliberación, el recorte de evidencia de
 * /api/analizar y la UI. Las ambiguas nunca son finalistas.
 */
export function elegirFinalistas(todas: ZonaRankeada[], n = TAMANO_FINALISTAS, top: ZonaRankeada[] = []): string[] {
  const ids = top.map((z) => z.zona);
  for (const z of todas) {
    if (ids.length >= n) break;
    if (z.normativa.permitido === true && !ids.includes(z.zona)) ids.push(z.zona);
  }
  return ids.slice(0, n);
}

/**
 * Evalúa las zonas con el registro de evaluadores y entrega el ranking del motor. Si el perfil
 * trae ubicación, solo se evalúan las zonas cuyo centroide cae dentro de su radio.
 */
export function analizarZonas(
  perfil: PerfilConUbicacion,
  zonas: Zona[],
  registro: RegistroEvaluadores = evaluadores,
): RankingMotor {
  const enRadio = zonasEnRadio(perfil, zonas);
  return calcularRanking(perfil, enRadio, evaluarZonas(perfil, enRadio, registro));
}

function normativaFaltante(zona: string): ResultadoNormativa {
  return {
    zona,
    dimension: "normativa",
    puntaje: 0,
    evidencia: [],
    fuente: [],
    permitido: "ambiguo",
    razon: RAZON_SIN_NORMATIVA,
  };
}

function rangoNormativa(n: ResultadoNormativa): number {
  return n.permitido === true ? 0 : 1;
}

function compararId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function acotar(puntaje: number): number {
  return Math.min(100, Math.max(0, puntaje));
}

function redondear(valor: number): number {
  return Math.round(Number((valor * 10).toFixed(6))) / 10;
}

export {
  distanciaM,
  RADIO_UBICACION_M,
  zonasEnRadio,
  type PerfilConUbicacion,
  type Ubicacion,
} from "./ubicacion";

export {
  evaluadores,
  evaluarZonas,
  type EvaluadorNormativa,
  type RegistroEvaluadores,
} from "./registro";

export {
  crearEvaluadorMock,
  crearEvaluadorNormativaMock,
  evaluadoresMock,
  evaluarConMocks,
  FUENTE_MOCK,
  type OpcionesNormativaMock,
  type ReglaNormativaMock,
} from "./evaluadores-mock";
