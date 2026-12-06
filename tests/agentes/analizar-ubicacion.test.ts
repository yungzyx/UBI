import { describe, expect, it } from "vitest";
import { analizar, type DependenciasAnalisis } from "@/lib/agentes/analizar";
import { dependenciasDemo } from "@/lib/agentes/dependencias";
import { LUGARES } from "@/lib/agentes/lugares";
import { analizarZonas, distanciaM } from "@/lib/motor";
import type { Zona } from "@/lib/types";
import { registroProvidencia, ZONA_BARROS_BORGONO, ZONAS_PROVIDENCIA } from "../fixtures/providencia-restaurante";

const MANUEL_MONTT = LUGARES.find((l) => l.nombre === "Metro Manuel Montt")!;
const TEXTO = "Quiero un restaurante familiar cerca del Metro Manuel Montt";

function deps(zonas: Zona[]): DependenciasAnalisis {
  return {
    ...dependenciasDemo(),
    llm: null,
    obtenerZonas: () => zonas,
    analizarZonas: (perfil, z) => analizarZonas(perfil, z, registroProvidencia()),
  };
}

describe("analizar con ubicación", () => {
  it("solo evalúa y devuelve zonas dentro del radio, y la descartada destacada es la mejor de ese radio", async () => {
    const { resultado } = await analizar(TEXTO, deps(ZONAS_PROVIDENCIA));
    expect(resultado.perfil).toMatchObject({ ubicacion: { referencia: "Metro Manuel Montt", radioM: 800 } });
    const enRadio = ZONAS_PROVIDENCIA.filter((z) => distanciaM(z.centroide, [MANUEL_MONTT.lng, MANUEL_MONTT.lat]) <= 800);
    expect(enRadio.length).toBeLessThan(ZONAS_PROVIDENCIA.length);
    expect(resultado.zonas.map((z) => z.id)).toEqual(enRadio.map((z) => z.id));
    const ids = new Set(enRadio.map((z) => z.id));
    for (const z of [...resultado.todas, ...resultado.descartadas]) expect(ids.has(z.zona)).toBe(true);
    expect(resultado.explicacion.descartadaDestacada?.zona).toBe(ZONA_BARROS_BORGONO);
  });

  it("si ninguna zona cae en el radio, ignora la ubicación y evalúa todas", async () => {
    const lejos = ZONAS_PROVIDENCIA.filter((z) => distanciaM(z.centroide, [MANUEL_MONTT.lng, MANUEL_MONTT.lat]) > 800);
    const { resultado } = await analizar(TEXTO, deps(lejos));
    expect(resultado.perfil).not.toHaveProperty("ubicacion");
    expect(resultado.zonas).toHaveLength(lejos.length);
  });
});
