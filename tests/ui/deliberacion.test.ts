import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DeliberacionZona } from "@/components/porque/Deliberacion";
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
    for (const i of propias) expect(html).toContain(i.texto.slice(0, 40).replace(/&/g, "&amp;").replace(/"/g, "&quot;"));
    expect(html).toContain("Moderador");
    expect(html).not.toContain("Ver la #1");
  });

  it("en otra zona del top ofrece ir a la #1", () => {
    const html = render(resultado.top[1].zona);
    expect(html).toContain("Ver la #1");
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
