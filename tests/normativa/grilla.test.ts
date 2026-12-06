import * as turf from "@turf/turf";
import { describe, expect, it } from "vitest";
import { evaluarNormativa } from "@/lib/normativa/evaluador";
import { zonasAnalisisProvidencia, zonasProvidencia } from "@/lib/normativa/grilla";
import { usosProvidencia } from "@/lib/normativa/prc-providencia";
import type { Perfil } from "@/lib/types";
import { pesosCon } from "../helpers/perfil";

const perfil = (giro: string): Perfil => ({
  giro,
  descripcionGiro: giro,
  publicoObjetivo: [],
  pesos: pesosCon({ demanda: 0.25, competencia: 0.25, costo: 0.25, acceso_metro: 0.25 }),
    factores: { parametros: {}, justificacion: {}, origen: "generico" },
  textoOriginal: giro,
});

describe("zonas de análisis de Providencia", () => {
  it("vienen de la capa PRC, con ids únicos y centroide dentro de su polígono", () => {
    expect(zonasAnalisisProvidencia.modo).toBe("prc");
    expect(zonasProvidencia.length).toBeGreaterThan(100);
    expect(new Set(zonasProvidencia.map((z) => z.id)).size).toBe(zonasProvidencia.length);
    for (const z of zonasProvidencia) {
      expect(z.zonaPRC, z.id).toBeDefined();
      expect(turf.booleanPointInPolygon(z.centroide, z.geometria), z.id).toBe(true);
    }
  });

  it("no incluyen parques, plazas, espacio público ni AVC", () => {
    const noEdificables = ["Espacio Público", "PqC", "PqI", "PqI(p)", "PqM", "Pqac", "PzC", "PzV", "Pzt", "AVC"];
    expect(zonasProvidencia.filter((z) => noEdificables.includes(z.zonaPRC!))).toEqual([]);
  });

  it("cada zona con cuadro tiene una sola regla: solo es ambigua si el cuadro pone una condición", () => {
    const r = evaluarNormativa(perfil("restaurante"), zonasProvidencia);
    expect(r.filter((x) => x.razon.includes("otras zonas del PRC"))).toEqual([]);
    for (const x of r) {
      const zona = zonasProvidencia.find((z) => z.id === x.zona)!.zonaPRC!;
      if (zona in usosProvidencia.zonas && x.permitido === "ambiguo") expect(x.razon, x.zona).toContain("con condiciones");
    }
  });

  it("con restaurante hay zonas permitidas y descartadas", () => {
    const r = evaluarNormativa(perfil("restaurante"), zonasProvidencia);
    expect(r.some((x) => x.permitido === true)).toBe(true);
    expect(r.some((x) => x.permitido === false)).toBe(true);
  });
});
