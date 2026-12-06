import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DeliberacionZona, MAX_PALABRAS_DEBATE, partirArgumento } from "@/components/porque/Deliberacion";
import type { ResultadoAnalisis } from "@/lib/types";
import caso from "../../data/demo-cache/restaurante-metro.json";

const resultado = (caso as unknown as { resultado: ResultadoAnalisis }).resultado;
const deliberacion = resultado.deliberacion!;

function render(zona: string) {
  return renderToStaticMarkup(
    createElement(DeliberacionZona, {
      deliberacion,
      perfil: resultado.perfil,
      zona,
      nombreGanadora: "La #1",
      onSeleccionar: () => {},
    }),
  );
}

describe("UI de la deliberación", () => {
  it("muestra una tarjeta por intervención de la zona, con su postura, y el resumen del moderador", () => {
    const zona = resultado.top[0].zona;
    const html = render(zona);
    const propias = deliberacion.intervenciones.filter((i) => i.zona === zona);
    expect(propias.length).toBeGreaterThan(0);
    expect(html.match(/<li /g)?.length).toBe(propias.length);
    for (const i of propias) expect(html).toContain(partirArgumento(i.texto, MAX_PALABRAS_DEBATE).primera.slice(0, 40).replace(/&/g, "&amp;").replace(/"/g, "&quot;"));
    expect(html).toContain("Moderador");
    expect(html).not.toContain("Ver la #1");
  });

  it("en otra zona del top ofrece ir a la #1", () => {
    const html = render(resultado.top[1].zona);
    expect(html).toContain("Ver la #1");
  });

  it("cada argumento muestra su primera oración (máx. 30 palabras) y pliega el resto", () => {
    expect(partirArgumento("Hay 40 restaurantes cerca. Eso atrae público.")).toEqual({
      primera: "Hay 40 restaurantes cerca.",
      resto: "Eso atrae público.",
    });
    expect(partirArgumento("La zona UpR (Art. 6.2.16, cuadro 36) permite restaurantes. La DOM confirma.").primera).toBe(
      "La zona UpR (Art. 6.2.16, cuadro 36) permite restaurantes.",
    );
    const largo = Array.from({ length: 40 }, (_, i) => `p${i}x`).join(" ") + ".";
    const { primera, resto } = partirArgumento(largo);
    expect(primera.split(" ")).toHaveLength(30);
    expect(primera.endsWith("…")).toBe(true);
    expect(resto.startsWith("…p30x")).toBe(true);
  });

  it("no muestra nada para una zona sin intervenciones", () => {
    expect(render("zona-inexistente")).toBe("");
  });
});

describe("Franja de impacto", () => {
  it("cuenta las cifras desde el resultado", async () => {
    const { cifrasImpacto } = await import("@/components/porque/FranjaImpacto");
    const c = cifrasImpacto(resultado);
    expect(c.analizadas).toBe(resultado.todas.length + resultado.descartadas.length);
    expect(c.descartadas).toBe(resultado.descartadas.filter((z) => z.normativa.permitido === false).length);
    expect(c.descartadas).toBeGreaterThan(0);
    expect(c.ambiguas).toBe(resultado.todas.filter((z) => z.normativa.permitido === "ambiguo").length);
    expect(c.factores).toBe(Object.values(resultado.perfil.pesos).filter((p) => p > 0).length);
    expect(c.fuentes).toBeGreaterThanOrEqual(4);
  });
});

describe("Radar del vector", () => {
  it("dibuja un eje por factor elegido y los vértices según el percentil", async () => {
    const { RadarFactores, verticesRadar } = await import("@/components/porque/RadarFactores");
    const { factoresElegidos } = await import("@/lib/factores");
    const zona = resultado.top[0];
    const factores = factoresElegidos(resultado.perfil.pesos);
    const html = renderToStaticMarkup(
      createElement(RadarFactores, { pesos: resultado.perfil.pesos, puntajes: zona.puntajes, etiqueta: "Zona" }),
    );
    expect(html.match(/<line /g)?.length).toBe(factores.length);
    const vertices = verticesRadar(factores, zona.puntajes);
    // distancia al centro proporcional al percentil (radio 84 = 100)
    const [cx, cy] = verticesRadar(factores, Object.fromEntries(factores.map((f) => [f, 0])) as typeof zona.puntajes)[0];
    factores.forEach((f, i) => {
      const d = Math.hypot(vertices[i][0] - cx, vertices[i][1] - cy);
      expect(d).toBeCloseTo((84 * zona.puntajes[f]) / 100, 5);
    });
  });

  it("no dibuja radar con menos de 3 factores", async () => {
    const { RadarFactores } = await import("@/components/porque/RadarFactores");
    // Todos los factores del perfil en 0 salvo dos (el caso del plan B puede usar factores fuera de los 7 de base).
    const pesos = { ...Object.fromEntries(Object.keys(resultado.perfil.pesos).map((f) => [f, 0])), demanda: 0.5, competencia: 0.5 } as typeof resultado.perfil.pesos;
    const html = renderToStaticMarkup(createElement(RadarFactores, { pesos, puntajes: resultado.top[0].puntajes, etiqueta: "Zona" }));
    expect(html).toBe("");
  });
});

describe("UI del plan de trámites", () => {
  it("muestra la advertencia, los pasos en orden con su fuente y marca los que pueden aplicar", async () => {
    const { VistaPlan } = await import("@/components/porque/PlanTramites");
    const plan = (await import("../../data/mock/plan-tramites.json")).default as unknown as import("@/lib/types").PlanTramites;
    const html = renderToStaticMarkup(createElement(VistaPlan, { plan }));
    expect(html).toContain("Guía referencial: la confirmación final corresponde a la municipalidad y a cada institución");
    let ultimo = -1;
    for (const paso of plan.pasos) {
      const i = html.indexOf(paso.nombre.replace(/&/g, "&amp;"));
      expect(i).toBeGreaterThan(ultimo);
      ultimo = i;
    }
    const puede = plan.pasos.filter((p) => p.aplica === "puede_aplicar").length;
    expect(html.split(">Puede aplicar</span>").length - 1).toBe(puede);
    if (plan.consultaDOM) expect(html).toContain("Copiar consulta");
  });
});
