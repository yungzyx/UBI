import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PanelPorque, topElegible } from "@/components/porque/PanelPorque";
import { cifrasImpacto, FranjaImpacto } from "@/components/porque/FranjaImpacto";
import type { ResultadoAnalisis } from "@/lib/types";
import caso from "../../data/demo-cache/restaurante-metro.json";

const resultado = (caso as unknown as { resultado: ResultadoAnalisis }).resultado;
const nombres = Object.fromEntries(resultado.zonas.map((z) => [z.id, { nombre: z.nombre ?? z.id }]));

describe("la UI solo muestra zonas elegibles por el Plan Regulador", () => {
  it("el caso tiene descartadas (si no, el test no prueba nada)", () => {
    expect(cifrasImpacto(resultado).descartadas).toBeGreaterThan(0);
  });

  it("topElegible: a lo más 3 zonas, todas permitidas, en el orden del ranking", () => {
    const top = topElegible(resultado);
    expect(top.length).toBeGreaterThan(0);
    expect(top.length).toBeLessThanOrEqual(3);
    for (const z of top) expect(z.normativa.permitido).toBe(true);
    expect(top.map((z) => z.zona)).toEqual(resultado.top.filter((z) => z.normativa.permitido === true).slice(0, 3).map((z) => z.zona));
  });

  it("el panel no lista descartadas ni ofrece «Ver más»", () => {
    const html = renderToStaticMarkup(
      createElement(PanelPorque, {
        resultado,
        infoZonas: nombres,
        seleccion: resultado.descartadas[0].zona,
        onSeleccionar: () => {},
        onVerLocales: () => {},
        cargando: false,
        deliberando: false,
      }),
    );
    expect(html).not.toMatch(/Descartadas por el Plan Regulador/);
    expect(html).not.toMatch(/Ver \d+ más/);
    for (const d of resultado.descartadas.slice(0, 5)) expect(html).not.toContain(nombres[d.zona].nombre);
  });

  it("la franja no muestra descartadas ni «a la DOM»", () => {
    const html = renderToStaticMarkup(createElement(FranjaImpacto, { resultado }));
    expect(html).not.toMatch(/descartadas|a la DOM/);
  });
});
