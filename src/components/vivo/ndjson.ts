/** Parte un buffer NDJSON en líneas completas; lo que queda sin salto de línea vuelve como `resto`. */
export function partirLineas(buffer: string): { lineas: string[]; resto: string } {
  const partes = buffer.split("\n");
  const resto = partes.pop() ?? "";
  return { lineas: partes.map((l) => l.trim()).filter(Boolean), resto };
}

/**
 * Cuenta regresiva para el usuario: nunca llega a 0 ni pasa a negativo mientras se espera.
 * - Más de 1,5 s: «~N s» (redondeado hacia arriba).
 * - 1,5 s o menos, o ya vencida: «casi listo».
 */
export function formatearRestante(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 1500) return "casi listo";
  return `~${Math.ceil(ms / 1000)} s`;
}

/** Progreso 0-1 entre el inicio y el fin estimado; tope 0,95 hasta que llegue el resultado. */
export function progresoEstimado(ahora: number, inicio: number, finEstimado: number): number {
  if (finEstimado <= inicio) return 0.95;
  return Math.min(0.95, Math.max(0, (ahora - inicio) / (finEstimado - inicio)));
}

/**
 * ¿Este evento cierra el stream? La pregunta siempre; el resultado, salvo que la Deliberación venga
 * después (entonces la cierra su evento); un error, solo si no trae detrás
 * un resultado del plan B. Sin esto, un bloqueo del Guardián terminaba en «el análisis se cortó».
 */
export function esEventoFinal(e: { tipo: string; planB?: unknown; deliberacionPendiente?: unknown }): boolean {
  if (e.tipo === "resultado") return e.deliberacionPendiente !== true;
  return e.tipo === "deliberacion" || e.tipo === "pregunta" || (e.tipo === "error" && e.planB !== true);
}
