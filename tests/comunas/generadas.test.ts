// Las comunas del Gran Santiago registradas por scripts/datos/registrar-comunas.ts: sus datos cargan, la
// normativa valida y las zonas apuntan a siglas que existen en su tabla de usos. No fija resultados: la
// normativa de 27 de ellas es inferida (datoDeEjemplo) y los datos de OSM de algunas pueden faltar.
import { describe, expect, it } from "vitest";
import { COMUNAS_GENERADAS } from "@/lib/comunas.generado";
import { COMUNAS_PREDETERMINADAS, COMUNAS_UBI, LISTA_COMUNAS, comunaDeZona } from "@/lib/comunas";
import { tablasUsos } from "@/lib/normativa/tabla";
import { zonasDeComuna } from "@/lib/zonas";
import { LUGARES } from "@/lib/agentes/lugares";

const GENERADAS = Object.keys(COMUNAS_GENERADAS);
const CON_ORDENANZA = ["santiago", "maipu", "san-bernardo"];

describe("comunas generadas", () => {
  it("todas están registradas con CUT único", () => {
    const cuts = LISTA_COMUNAS.map((c) => COMUNAS_UBI[c].cut);
    expect(new Set(cuts).size).toBe(cuts.length);
    expect(GENERADAS.length).toBeGreaterThan(0);
  });

  it("las predeterminadas son las cuatro con integración manual", () => {
    expect(COMUNAS_PREDETERMINADAS).toEqual(["providencia", "nunoa", "las-condes", "la-florida"]);
  });

  it.each(GENERADAS)("%s: zonas y tabla de usos", (slug) => {
    const zonas = zonasDeComuna(slug as never);
    expect(zonas.length).toBeGreaterThan(50);
    expect(comunaDeZona(zonas[0].id)).toBe(slug);
    const tabla = tablasUsos[slug as keyof typeof tablasUsos];
    expect(tabla.zonas.length).toBeGreaterThan(0);
    const codigos = new Set(tabla.zonas.map((z) => z.codigo));
    for (const z of zonas) if (z.zonaPRC) expect(codigos.has(z.zonaPRC)).toBe(true);
  });

  it("la normativa inferida declara que lo es", () => {
    for (const slug of GENERADAS.filter((s) => !CON_ORDENANZA.includes(s))) {
      const tabla = tablasUsos[slug as keyof typeof tablasUsos];
      expect(tabla.datoDeEjemplo).toBe(true);
      expect(tabla.fuente.detalle).toMatch(/INFERIDA/);
    }
  });

  it("el gazetteer trae las estaciones de Metro de las comunas nuevas", () => {
    expect(LUGARES.filter((l) => GENERADAS.includes(l.comuna ?? "")).length).toBeGreaterThan(20);
  });
});
