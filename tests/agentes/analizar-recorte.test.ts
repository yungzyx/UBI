import { describe, expect, it } from "vitest";
import { analizar, TAMANO_SHORTLIST } from "@/lib/agentes/analizar";
import { dependenciasDemo } from "@/lib/agentes/dependencias";

const LIMITE_SIN_UBICACION = 2.5 * 1024 * 1024;
const TEXTO_SIN_UBICACION = "Quiero abrir un restaurante para trabajadores de oficina con un arriendo de hasta 2 millones";

describe("recorte de evidencia sin ubicación", () => {
  it("toda la comuna cabe holgada bajo el límite de Vercel (4,5 MB): puntajes y normativa para todas, evidencia solo en shortlist, top y destacada", async () => {
    const { resultado } = await analizar(TEXTO_SIN_UBICACION, { ...dependenciasDemo(), llm: null });
    expect(resultado.perfil).not.toHaveProperty("ubicacion");
    expect(resultado.zonas.length).toBeGreaterThan(1000);
    expect(Buffer.byteLength(JSON.stringify(resultado))).toBeLessThan(LIMITE_SIN_UBICACION);

    const destacada = resultado.explicacion.descartadaDestacada?.zona;
    const conservar = new Set([
      ...resultado.todas.slice(0, TAMANO_SHORTLIST).map((z) => z.zona),
      ...resultado.top.map((z) => z.zona),
      ...(destacada ? [destacada] : []),
    ]);
    for (const z of resultado.todas) {
      expect(Object.keys(z.puntajes)).toHaveLength(4);
      expect(z.normativa.razon).toBeTruthy();
      if (conservar.has(z.zona)) {
        expect(z.resultados).toHaveLength(4);
        expect([z.normativa, ...z.resultados].every((r) => r.evidencia.length > 0)).toBe(true);
      } else {
        expect(z.resultados).toEqual([]);
        expect(z.normativa.evidencia).toEqual([]);
        expect(z.normativa.fuente.length).toBeGreaterThan(0);
      }
    }
    for (const d of resultado.descartadas) {
      expect(d.normativa.articulo).toBeTruthy();
      expect(d.normativa.evidencia.length > 0).toBe(d.zona === destacada);
    }
    for (const t of resultado.top) expect(t.resultados.every((r) => r.evidencia.length > 0)).toBe(true);
  });

  it("con ubicación no recorta", async () => {
    const { resultado } = await analizar("Restaurante cerca del Metro Manuel Montt", { ...dependenciasDemo(), llm: null });
    expect(resultado.perfil).toMatchObject({ ubicacion: { referencia: "Metro Manuel Montt" } });
    expect(resultado.todas.every((z) => z.resultados.every((r) => r.evidencia.length > 0))).toBe(true);
  });
});
