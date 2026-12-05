import { resultadoAnalisisMock } from "@/lib/mock";
import type { Perfil, ResultadoEvaluador, Zona } from "@/lib/types";

export function evaluarConMockEsqueleto(_perfil: Perfil, zonas: Zona[]): ResultadoEvaluador[] {
  const ids = new Set(zonas.map((z) => z.id));
  const m = resultadoAnalisisMock;
  return [
    ...m.todas.flatMap((z) => [z.normativa, ...z.resultados]),
    ...m.descartadas.map((d) => d.normativa),
  ].filter((r) => ids.has(r.zona));
}
