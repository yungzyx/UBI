import { describe, expect, it } from "vitest";
import { CASOS_DEMO_TEXTOS } from "@/lib/agentes/casos-demo";
import { interpretarSinLLM, perfilDesdeLLM } from "@/lib/agentes/interprete";
import { analizarZonas } from "@/lib/motor";
import { zonasProvidencia } from "@/lib/zonas";

/**
 * Regresión del demo con los datos reales: registro por defecto (los cinco evaluadores reales)
 * sobre las 1.523 zonas de data/zonas.geojson, con el perfil del intérprete sin LLM (camino
 * del fallback). Si un cambio en datos o evaluadores rompe la historia del demo, falla acá.
 */

const BARROS_BORGONO = "mz-13123021005011"; // Dr. Manuel Barros Borgoño 252, zona UpR y Er (scripts/datos/README.md)

const zonas = zonasProvidencia();
const ids = new Set(zonas.map((z) => z.id));
const analizarCaso = (id: string) => {
  const caso = CASOS_DEMO_TEXTOS.find((c) => c.id === id)!;
  const perfil = interpretarSinLLM(caso.texto);
  return { perfil, ranking: analizarZonas(perfil, zonas) };
};

// Solo los casos de restaurante: sin LLM, un giro abierto (zapatería, veterinaria) queda «ambiguo» a
// propósito (AGENTS.md, regla 4 del catálogo de factores). Los casos abiertos se prueban con su perfil
// del LLM guardado en el plan B (tests/agentes/analizar.test.ts).
const CASOS_SIN_LLM = CASOS_DEMO_TEXTOS.filter((c) => c.id.startsWith("restaurante-"));

describe.each(CASOS_SIN_LLM.map((c) => c.id))("caso de demo %s con datos reales", (id) => {
  const { ranking } = analizarCaso(id);

  it("solo devuelve zonas de Providencia", () => {
    for (const z of [...ranking.todas, ...ranking.descartadas]) expect(ids.has(z.zona)).toBe(true);
  });

  it("recomienda 3 zonas permitidas por el PRC", () => {
    expect(ranking.top).toHaveLength(3);
    for (const z of ranking.top) expect(z.normativa.permitido).toBe(true);
  });

  it("descarta zonas por el PRC citando el artículo de la ordenanza", () => {
    expect(ranking.descartadas.length).toBeGreaterThan(0);
    for (const d of ranking.descartadas) {
      expect(d.normativa.permitido).toBe(false);
      expect(d.normativa.articulo).toMatch(/^Art\. 6\.2\.\d+, cuadro \d+$/);
    }
  });
});

/** Factores que elegiría el análisis con IA para un restaurante familiar (como en el plan B). */
const SALIDA_RESTAURANTE = {
  giro: "restaurante familiar",
  descripcionGiro: "Restaurante familiar",
  publicoObjetivo: ["familias_jovenes"],
  giroNormativa: "restaurante",
  factores: {
    demanda: { peso: 0.35, publicos: ["familias_jovenes"], radioM: 400 },
    competencia: { peso: 0.25, etiquetas: ["amenity=restaurant", "amenity=fast_food"], radioM: 400, sentido: "evitar" },
    costo: { peso: 0.2 },
    acceso_metro: { peso: 0.2 },
  },
};

describe("momento whoa: restaurante cerca del Metro Manuel Montt", () => {
  const caso = CASOS_DEMO_TEXTOS.find((c) => c.id === "restaurante-metro")!;
  const perfil = perfilDesdeLLM(SALIDA_RESTAURANTE, caso.texto);
  const ranking = analizarZonas(perfil, zonas);

  it("el intérprete ubica el caso en el Metro Manuel Montt", () => {
    expect(perfil.ubicacion?.referencia).toBe("Metro Manuel Montt");
  });

  it("la mejor zona descartada habría superado a la #1 del top", () => {
    expect(ranking.descartadas[0].puntajeSinFiltro).toBeGreaterThan(ranking.top[0].puntajeFinal);
  });

  it("Barros Borgoño queda descartada por el Art. 6.2.14, cuadro 34", () => {
    const bb = ranking.descartadas.find((d) => d.zona === BARROS_BORGONO);
    expect(bb).toBeDefined();
    expect(bb!.normativa.articulo).toBe("Art. 6.2.14, cuadro 34");
    expect(ranking.todas.map((z) => z.zona)).not.toContain(BARROS_BORGONO);
  });
});
