import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { avisoSinTop, PanelPorque } from "@/components/porque/PanelPorque";
import type { ResultadoAnalisis } from "@/lib/types";
import caso from "../../data/demo-cache/restaurante-metro.json";

const base = (caso as unknown as { resultado: ResultadoAnalisis }).resultado;
const conNormativa = (permitido: true | false | "ambiguo") => ({ ...base.todas[0].normativa, permitido });

/** «Hacer una morgue»: sin uso equivalente en el Plan Regulador, todas las zonas quedan ambiguas. */
const morgue: ResultadoAnalisis = {
  ...base,
  perfil: { ...base.perfil, descripcionGiro: "morgue", factores: { ...base.perfil.factores, giroNormativa: undefined } },
  top: [],
  todas: base.todas.slice(0, 40).map((z) => ({ ...z, normativa: conNormativa("ambiguo") })),
  descartadas: [],
};

/** Giro con fila en el Plan Regulador, pero prohibido en todas las zonas analizadas. */
const prohibido: ResultadoAnalisis = {
  ...base,
  top: [],
  todas: base.todas.slice(0, 5).map((z) => ({ ...z, normativa: conNormativa("ambiguo") })),
  descartadas: base.descartadas.slice(0, 3),
};

describe("sin top: UBI explica por qué no recomienda ninguna zona", () => {
  it("con top no hay aviso", () => {
    expect(avisoSinTop(base)).toBeNull();
  });

  it("giro sin uso equivalente en el Plan Regulador: lo dice y deriva a la DOM", () => {
    const aviso = avisoSinTop(morgue)!;
    expect(aviso.titulo).toBe("No podemos confirmar dónde se permite «morgue»");
    expect(aviso.texto).toContain("no aparece en el Plan Regulador");
    expect(aviso.texto).toContain("40 zonas");
    expect(aviso.texto).toContain("Dirección de Obras Municipales");
  });

  it("giro prohibido en todas las zonas: lo dice con sus cifras", () => {
    const aviso = avisoSinTop(prohibido)!;
    expect(aviso.titulo).toBe("Ninguna zona analizada permite tu giro");
    expect(aviso.texto).toContain("3 zonas");
    expect(aviso.texto).toContain("5 zonas");
  });

  it("el panel muestra el aviso en vez del ranking vacío", () => {
    const html = renderToStaticMarkup(
      createElement(PanelPorque, { resultado: morgue, infoZonas: {}, seleccion: null, onSeleccionar: () => {}, onVerLocales: () => {} }),
    );
    expect(html).toContain("No podemos confirmar dónde se permite «morgue»");
    expect(html).not.toContain("Selecciona una zona en el mapa");
  });
});
