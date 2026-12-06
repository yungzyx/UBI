import type { Dimension, Evidencia, FactorId, Fuente, ResultadoEvaluador } from "@/lib/types";

/**
 * Matriz precalculada zona × factor para los factores que miden el lugar y no el negocio (Costo, Metro,
 * Buses y Auto). La genera `scripts/datos/precalcular-factores.ts` con los mismos evaluadores del motor
 * y la carga el registro: una búsqueda ya no recalcula esos factores en las ~10.000 zonas, ni siquiera
 * en el primer arranque del servidor. Un test compara la matriz con los evaluadores zona por zona.
 *
 * Formato compacto: las fuentes y los textos se guardan una vez en tablas y cada zona apunta a ellas.
 * Cada resultado es `[puntaje, sinDato (0|1), índices de fuentes, filas de evidencia]` y cada fila es
 * `[dato, valor, unidad (-1 si no hay), fuente]`; un valor de texto va como `[índice]`.
 */

/** Factor y variante (`clave` de `memoPorZona`) que se precalculan. */
export const VARIANTES_PRECALCULADAS: readonly { factor: FactorId; clave: string }[] = [
  { factor: "costo", clave: "" },
  { factor: "costo", clave: "con-presupuesto" },
  { factor: "acceso_metro", clave: "" },
  { factor: "acceso_buses", clave: "" },
  { factor: "acceso_vehicular", clave: "" },
];

type ValorCodificado = number | [number];
type FilaCodificada = [number, ValorCodificado, number, number];
type ResultadoCodificado = [number, 0 | 1, number[], FilaCodificada[]];

export interface MatrizPrecalculada {
  version: 1;
  generado: string;
  zonas: number;
  textos: string[];
  fuentes: Fuente[];
  /** `${factor}|${clave}` → zona → resultado codificado. */
  factores: Record<string, Record<string, ResultadoCodificado>>;
}

export const claveVariante = (factor: FactorId, clave: string) => `${factor}|${clave}`;

/** Codifica los resultados de cada variante. `resultados` va por `claveVariante`. */
export function codificar(resultados: Record<string, ResultadoEvaluador[]>, zonas: number, generado: string): MatrizPrecalculada {
  const textos: string[] = [];
  const indiceTexto = new Map<string, number>();
  const texto = (t: string) => {
    let i = indiceTexto.get(t);
    if (i === undefined) indiceTexto.set(t, (i = textos.push(t) - 1));
    return i;
  };
  const fuentes: Fuente[] = [];
  const indiceFuente = new Map<string, number>();
  const fuente = (f: Fuente) => {
    const k = JSON.stringify(f);
    let i = indiceFuente.get(k);
    if (i === undefined) indiceFuente.set(k, (i = fuentes.push(f) - 1));
    return i;
  };
  const factores: MatrizPrecalculada["factores"] = {};
  for (const [variante, lista] of Object.entries(resultados)) {
    const porZona: Record<string, ResultadoCodificado> = {};
    for (const r of lista) {
      const filas = r.evidencia.map(
        (e): FilaCodificada => [texto(e.dato), typeof e.valor === "number" ? e.valor : [texto(e.valor)], e.unidad === undefined ? -1 : texto(e.unidad), fuente(e.fuente)],
      );
      porZona[r.zona] = [r.puntaje, r.sinDato ? 1 : 0, r.fuente.map(fuente), filas];
    }
    factores[variante] = porZona;
  }
  return { version: 1, generado, zonas, textos, fuentes, factores };
}

/** Reconstruye el resultado de una zona, con las mismas claves y en el mismo orden que el evaluador. */
export function decodificar(matriz: MatrizPrecalculada, variante: string, zona: string): ResultadoEvaluador | undefined {
  const r = matriz.factores[variante]?.[zona];
  if (!r) return undefined;
  const [puntaje, sinDato, fuentes, filas] = r;
  const dimension = variante.slice(0, variante.indexOf("|")) as Dimension;
  const evidencia = filas.map(([dato, valor, unidad, f]): Evidencia => ({
    dato: matriz.textos[dato],
    valor: typeof valor === "number" ? valor : matriz.textos[valor[0]],
    ...(unidad === -1 ? {} : { unidad: matriz.textos[unidad] }),
    fuente: matriz.fuentes[f],
  }));
  const fuente = fuentes.map((i) => matriz.fuentes[i]);
  return { zona, dimension, puntaje, evidencia, fuente, ...(sinDato ? { sinDato: true as const } : {}) };
}
