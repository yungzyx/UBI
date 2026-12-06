import type { ResultadoAnalisis, ZonaDescartada, ZonaRankeada } from "@/lib/types";

export interface InfoZona {
  nombre: string;
  zonaPRC?: string;
}

export type ZonaSeleccionada =
  | { tipo: "rankeada"; datos: ZonaRankeada; puesto: number; total: number; enTop: number | null }
  | { tipo: "descartada"; datos: ZonaDescartada };

export function ordenarRanking(resultado: ResultadoAnalisis): ZonaRankeada[] {
  return [...resultado.todas].sort((a, b) => b.puntajeFinal - a.puntajeFinal);
}

export function puestoEnTop(resultado: ResultadoAnalisis, zona: string): number | null {
  const indice = resultado.top.findIndex((z) => z.zona === zona);
  return indice === -1 ? null : indice + 1;
}

export function buscarZona(resultado: ResultadoAnalisis, zona: string): ZonaSeleccionada | null {
  const descartada = resultado.descartadas.find((z) => z.zona === zona);
  if (descartada) return { tipo: "descartada", datos: descartada };
  const ranking = ordenarRanking(resultado);
  const indice = ranking.findIndex((z) => z.zona === zona);
  const datos = ranking[indice] ?? resultado.top.find((z) => z.zona === zona);
  if (!datos) return null;
  return {
    tipo: "rankeada",
    datos,
    puesto: indice === -1 ? ranking.length + 1 : indice + 1,
    total: ranking.length,
    enTop: puestoEnTop(resultado, zona),
  };
}

/** Puesto que habría tenido entre las zonas recomendables; lo calcula el motor (`posicionSinFiltro`). */
export function puestoSinFiltro(_resultado: ResultadoAnalisis, descartada: ZonaDescartada): number {
  return descartada.posicionSinFiltro;
}
