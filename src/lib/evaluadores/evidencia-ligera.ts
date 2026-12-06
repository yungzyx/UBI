import type { Evidencia, Fuente } from "@/lib/types";

/**
 * Quita de cada evidencia el `detalle` de su fuente cuando es el mismo de una fuente que el resultado
 * ya lista en `fuente[]`. El dato sigue citado (nombre, url, fecha) y el detalle completo queda una
 * vez por resultado, no repetido en cada línea: con ~1.500 zonas la diferencia es de megas.
 */
export function aligerarEvidencia(evidencia: Evidencia[], fuentes: Fuente[]): Evidencia[] {
  const detalles = new Set(fuentes.map((f) => `${f.nombre}\u0000${f.detalle ?? ""}`));
  return evidencia.map((e) => {
    if (!e.fuente.detalle || !detalles.has(`${e.fuente.nombre}\u0000${e.fuente.detalle}`)) return e;
    const { detalle: _omitido, ...fuente } = e.fuente;
    return { ...e, fuente };
  });
}
