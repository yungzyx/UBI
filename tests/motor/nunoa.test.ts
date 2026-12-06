import { describe, expect, it } from "vitest";
import { analizar } from "@/lib/agentes/analizar";
import { dependenciasDemo } from "@/lib/agentes/dependencias";
import { COMUNAS_PREDETERMINADAS, comunaDeZona, LISTA_COMUNAS } from "@/lib/comunas";
import { evaluadores } from "@/lib/motor/registro";
import { evaluarNormativa } from "@/lib/normativa";
import { zonasDeComuna, zonasUBI } from "@/lib/zonas";

const sinLLM = () => ({ ...dependenciasDemo(), llm: null });

describe("Ñuñoa conectada al motor", () => {
  const nunoa = zonasDeComuna("nunoa");

  it("las zonas de todas las comunas se cargan, con ids únicos y la comuna correcta", () => {
    const todas = zonasUBI();
    expect(nunoa.length).toBeGreaterThan(1_000);
    expect(todas.length).toBe(LISTA_COMUNAS.reduce((n, c) => n + zonasDeComuna(c).length, 0));
    expect(new Set(todas.map((z) => z.id)).size).toBe(todas.length);
    for (const z of nunoa) expect(comunaDeZona(z.id)).toBe("nunoa");
    expect(comunaDeZona("mz-13123011001001")).toBe("providencia");
  });

  it("la normativa de una zona de Ñuñoa sale de la ordenanza de Ñuñoa", () => {
    const z = nunoa.find((x) => x.zonaPRC === "Z-4C")!;
    const perfil = { giro: "bar", descripcionGiro: "bar", factores: { giroNormativa: "bar" } } as never;
    const [r] = evaluarNormativa(perfil, [z]);
    expect(r.permitido).toBe(false); // art. 25: Z-4C prohíbe «Restaurantes, Bares»
    expect(r.fuente[0].nombre).toContain("Ñuñoa");
  });

  it("los evaluadores de UBIA-9 tienen datos para las zonas de Ñuñoa", () => {
    const muestra = nunoa.filter((z) => z.zonaPRC).slice(0, 40);
    const perfil = {
      giro: "cafeteria",
      publicoObjetivo: ["residentes"],
      factores: { parametros: { competencia: { etiquetas: ["amenity=cafe"], radioM: 300, sentido: "evitar" } }, justificacion: {}, origen: "generico" },
    } as never;
    for (const factor of ["demanda", "competencia", "costo", "acceso_metro", "acceso_buses"] as const) {
      const r = evaluadores[factor](perfil, muestra);
      expect(r.filter((x) => x.sinDato).length, factor).toBeLessThan(muestra.length / 4);
      expect(new Set(r.map((x) => x.puntaje)).size, factor).toBeGreaterThan(1);
    }
  });

  it("«en Ñuñoa» manda en el top: solo zonas permitidas de Ñuñoa", async () => {
    const { resultado } = await analizar("Quiero abrir una cafetería en Ñuñoa", sinLLM());
    expect((resultado.perfil as { comuna?: string }).comuna).toBe("nunoa");
    expect(resultado.top.length).toBeGreaterThan(0);
    for (const z of resultado.top) {
      expect(comunaDeZona(z.zona)).toBe("nunoa");
      expect(z.normativa.permitido).toBe(true);
    }
    // De otra comuna solo viaja la mejor zona del motor, para la comparación.
    const ajenas = resultado.zonas.filter((z) => comunaDeZona(z.id) !== "nunoa").map((z) => z.id);
    expect(ajenas).toEqual(resultado.comparacion ? [resultado.comparacion.motor.mejor.zona] : []);
  });

  // Diseño 2026-12-06 (refinar, comparar y analizar en vivo): sin comuna ni ubicación se analizan todas
  // las comunas cargadas y se muestra la comuna de la #1, sin comparación.
  it("sin comuna ni ubicación analiza las comunas predeterminadas y muestra la de la #1", async () => {
    const etapas: string[][] = [];
    const { resultado } = await analizar("Quiero abrir una cafetería", sinLLM(), {
      alEtapa: (e) => {
        if (e.tipo === "perfil") etapas.push(e.comunas);
      },
    });
    expect(etapas[0].sort()).toEqual([...COMUNAS_PREDETERMINADAS].sort());
    const comuna = comunaDeZona(resultado.top[0].zona);
    expect(resultado.zonas.every((z) => comunaDeZona(z.id) === comuna)).toBe(true);
    expect(resultado.comparacion).toBeUndefined();
  });
});
