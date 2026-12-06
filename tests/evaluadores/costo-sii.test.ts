import { describe, expect, it } from "vitest";
import {
  evaluarCostoSii,
  evaluarCostoZona,
  muestrasDeZona,
  suelo,
  valorSueloZona,
} from "@/lib/evaluadores/costo-sii";
import { zonasProvidencia } from "@/lib/normativa/grilla";
import { leerRespuesta, pesos } from "../../scripts/datos/suelo-providencia";

describe("script: lectura del visor del SII", () => {
  it("convierte pesos con puntos", () => {
    expect(pesos("$1.528.796")).toBe(1_528_796);
  });

  it("lee AH, valor y rango de la respuesta; sin capas devuelve undefined", () => {
    const r = {
      data: {
        datosCapas: [
          {
            datos: [
              { etiqueta: "Código Área Homogénea", valor: "CMA035" },
              { etiqueta: "Rango Superficie Predial (en m²)", valor: " 280 - 1.700  m²" },
              { etiqueta: "Valor m² de Terreno", valor: "$1.528.796" },
            ],
          },
        ],
      },
    };
    expect(leerRespuesta(r)).toEqual({ ah: "CMA035", valorM2: 1_528_796, rangoSuperficie: "280 - 1.700 m²" });
    expect(leerRespuesta({ data: { datosCapas: [] } })).toBeUndefined();
  });
});

describe("datos de suelo", () => {
  it("cubren casi todas las manzanas y cada AH tiene un solo valor", () => {
    expect(suelo.muestras.length).toBeGreaterThan(800);
    for (const m of suelo.muestras) {
      expect(m.valorM2).toBeGreaterThan(0);
      expect(suelo.ahs[m.ah].valorM2).toBe(m.valorM2);
    }
    expect(suelo.fuente.nombre).toContain("SII");
  });

  it("el punto de Los Leones verificado a mano cae en CMA035", () => {
    expect(suelo.ahs.CMA035?.valorM2).toBe(1_528_796);
  });
});

describe("evaluarCostoSii", () => {
  it("cumple el contrato y discrimina entre zonas", () => {
    const r = evaluarCostoSii({} as never, zonasProvidencia);
    expect(r.map((x) => x.zona)).toEqual(zonasProvidencia.map((z) => z.id));
    for (const x of r) {
      expect(x.dimension).toBe("costo");
      expect(x.puntaje).toBeGreaterThanOrEqual(0);
      expect(x.puntaje).toBeLessThanOrEqual(100);
      for (const e of x.evidencia) expect(e.fuente.nombre).toContain("SII");
    }
    expect(new Set(r.map((x) => x.puntaje)).size).toBeGreaterThan(20);
  });

  it("suelo más caro → menos puntaje", () => {
    const r = zonasProvidencia
      .map((z) => ({ v: valorSueloZona(z), p: evaluarCostoZona({}, z).puntaje }))
      .filter((x) => x.v !== undefined);
    for (const a of r) for (const b of r) if (a.v! < b.v!) expect(a.p).toBeGreaterThanOrEqual(b.p);
  });

  it("no depende del giro ni del público", () => {
    const zonas = zonasProvidencia.slice(0, 15);
    expect(evaluarCostoSii({ giro: "bar" } as never, zonas)).toEqual(evaluarCostoSii({ giro: "farmacia" } as never, zonas));
  });

  it("con presupuesto en el perfil, aclara que no lo compara (no inventa arriendos)", () => {
    const r = evaluarCostoZona({ presupuestoArriendoMensualCLP: 1_500_000 }, zonasProvidencia[0]);
    expect(String(r.evidencia.find((e) => e.dato === "Presupuesto de arriendo")?.valor)).toContain("No se compara");
  });

  it("la mayoría de las zonas tiene muestras propias", () => {
    const propias = zonasProvidencia.filter((z) => {
      const m = muestrasDeZona(z);
      return m.muestras.length > 0 && m.cercana === undefined;
    }).length;
    expect(propias / zonasProvidencia.length).toBeGreaterThan(0.8);
  });
});
