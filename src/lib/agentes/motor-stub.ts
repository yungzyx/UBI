import type {
  DimensionPonderada,
  Perfil,
  ResultadoEvaluador,
  ResultadoNormativa,
  Zona,
  ZonaDescartada,
  ZonaRankeada,
} from "@/lib/types";

const DIMENSIONES: DimensionPonderada[] = ["demanda", "competencia", "costo", "accesibilidad"];

export function calcularRankingStub(
  perfil: Perfil,
  zonas: Zona[],
  resultados: ResultadoEvaluador[],
): { top: ZonaRankeada[]; todas: ZonaRankeada[]; descartadas: ZonaDescartada[] } {
  const todas: ZonaRankeada[] = [];
  const descartadas: ZonaDescartada[] = [];
  for (const { id } of zonas) {
    const propios = resultados.filter((r) => r.zona === id);
    const normativa = propios.find((r): r is ResultadoNormativa => r.dimension === "normativa");
    if (!normativa) continue;
    const ponderados = propios.filter((r) => r.dimension !== "normativa");
    const puntajes = Object.fromEntries(
      DIMENSIONES.map((d) => [d, ponderados.find((r) => r.dimension === d)?.puntaje ?? 0]),
    ) as Record<DimensionPonderada, number>;
    const presentes = DIMENSIONES.filter((d) => ponderados.some((r) => r.dimension === d));
    const peso = presentes.reduce((s, d) => s + perfil.pesos[d], 0);
    const puntaje = peso > 0 ? presentes.reduce((s, d) => s + perfil.pesos[d] * puntajes[d], 0) / peso : 0;
    const puntajeFinal = Math.round(puntaje * 10) / 10;
    if (normativa.permitido === false) descartadas.push({ zona: id, normativa, puntajeSinFiltro: puntajeFinal });
    else todas.push({ zona: id, puntajeFinal, puntajes, normativa, resultados: ponderados });
  }
  todas.sort((a, b) => b.puntajeFinal - a.puntajeFinal || a.zona.localeCompare(b.zona));
  descartadas.sort((a, b) => b.puntajeSinFiltro - a.puntajeSinFiltro || a.zona.localeCompare(b.zona));
  return { top: todas.slice(0, 3), todas, descartadas };
}
