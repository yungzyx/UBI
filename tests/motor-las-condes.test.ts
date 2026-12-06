import { describe, expect, it } from "vitest";
import { analizar } from "@/lib/agentes/analizar";
import { dependenciasDemo } from "@/lib/agentes/dependencias";
import { comunaDeZona } from "@/lib/comunas";
import { evaluadores } from "@/lib/motor/registro";
import { evaluarNormativa } from "@/lib/normativa";
import { zonasDeComuna } from "@/lib/zonas";

const sinLLM = () => ({ ...dependenciasDemo(), llm: null });

describe("Las Condes conectada al motor", () => {
  const lasCondes = zonasDeComuna("las-condes");

  it("sus zonas se cargan con ids únicos y la comuna correcta", () => {
    expect(lasCondes.length).toBeGreaterThan(2_000);
    expect(new Set(lasCondes.map((z) => z.id)).size).toBe(lasCondes.length);
    for (const z of lasCondes) expect(comunaDeZona(z.id)).toBe("las-condes");
  });

  it("la normativa de una zona de Las Condes sale de la ordenanza de Las Condes", () => {
    const z = lasCondes.find((x) => x.zonaPRC)!;
    const perfil = { giro: "restaurante", descripcionGiro: "restaurante", factores: { giroNormativa: "restaurante" } } as never;
    const [r] = evaluarNormativa(perfil, [z]);
    expect(r.fuente[0].nombre).toContain("Las Condes");
  });

  it("los evaluadores de UBIA-9 tienen datos para las zonas de Las Condes", () => {
    const muestra = lasCondes.filter((z) => z.zonaPRC).slice(0, 40);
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

  it("«en Las Condes» manda en el top: solo zonas permitidas de Las Condes", async () => {
    const { resultado } = await analizar("Quiero abrir una cafetería en Las Condes", sinLLM());
    expect((resultado.perfil as { comuna?: string }).comuna).toBe("las-condes");
    expect(resultado.top.length).toBeGreaterThan(0);
    for (const z of resultado.top) {
      expect(comunaDeZona(z.zona)).toBe("las-condes");
      expect(z.normativa.permitido).toBe(true);
    }
    // De otra comuna solo viaja la mejor zona del motor, para la comparación.
    const ajenas = resultado.zonas.filter((z) => comunaDeZona(z.id) !== "las-condes").map((z) => z.id);
    expect(ajenas).toEqual(resultado.comparacion ? [resultado.comparacion.motor.mejor.zona] : []);
  }, 60_000);
});
