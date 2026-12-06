import * as turf from "@turf/turf";
import type { Polygon } from "geojson";
import { describe, expect, it } from "vitest";
import { calcularRanking, crearEvaluadorMock } from "@/lib/motor";
import { calcularSello, evaluarNormativa, evaluarZona } from "@/lib/normativa/evaluador";
import { zonaPrcEnPunto } from "@/lib/normativa/prc-providencia";
import type { Perfil, Zona } from "@/lib/types";
import { pesosCon } from "../helpers/perfil";

// Puntos de Providencia y su zona PRC según la capa del MINVU (verificados en el test de abajo).
const PUNTOS = {
  providenciaLosLeones: [-70.6086, -33.4217] as [number, number], // UpEC
  pocuroHolanda: [-70.6018, -33.43] as [number, number], // UpR y Er
  barrioItalia: [-70.6215, -33.444] as [number, number], // UR
  santiagoCentro: [-70.65, -33.45] as [number, number], // fuera de la comuna
};

function zonaChica(id: string, centro: [number, number], radioM = 25): Zona {
  const geometria = turf.circle(centro, radioM / 1000, { steps: 6, units: "kilometers" }).geometry as Polygon;
  return { id, geometria, centroide: centro };
}

function perfil(giro: string): Perfil {
  return {
    giro,
    descripcionGiro: giro,
    publicoObjetivo: [],
    pesos: pesosCon({ demanda: 0.25, competencia: 0.25, costo: 0.25, acceso_metro: 0.25 }),
    factores: { parametros: {}, justificacion: {}, origen: "generico" },
    textoOriginal: giro,
  };
}

describe("puntos de referencia", () => {
  it("caen en la zona PRC esperada", () => {
    expect(zonaPrcEnPunto(PUNTOS.providenciaLosLeones)?.zona).toBe("UpEC");
    expect(zonaPrcEnPunto(PUNTOS.pocuroHolanda)?.zona).toBe("UpR y Er");
    expect(zonaPrcEnPunto(PUNTOS.barrioItalia)?.zona).toBe("UR");
    expect(zonaPrcEnPunto(PUNTOS.santiagoCentro)).toBeUndefined();
  });
});

describe("evaluarZona", () => {
  it("bar en UpEC: permitido, con artículo y fuentes", () => {
    const r = evaluarZona(perfil("bar"), zonaChica("a", PUNTOS.providenciaLosLeones));
    expect(r.permitido).toBe(true);
    expect(r.puntaje).toBe(100);
    expect(r.articulo).toBe("Art. 6.2.17, cuadro 37");
    expect(r.dimension).toBe("normativa");
    expect(r.fuente.length).toBeGreaterThan(0);
    expect(r.evidencia[0].valor).toMatch(/^UpEC/);
  });

  it("bar en UR: prohibido y la razón cita el cuadro 32", () => {
    const r = evaluarZona(perfil("bar"), zonaChica("b", PUNTOS.barrioItalia));
    expect(r.permitido).toBe(false);
    expect(r.puntaje).toBe(0);
    expect(r.razon).toContain("cuadro 32");
  });

  it("cafetería en UR: condicionado → ambiguo, con la condición en la evidencia", () => {
    const r = evaluarZona(perfil("cafeteria"), zonaChica("c", PUNTOS.barrioItalia));
    expect(r.permitido).toBe("ambiguo");
    expect(r.evidencia.find((e) => e.dato === "Condición")?.valor).toContain("sin patente de alcohol");
  });

  it("una zona con zonaPRC explícita usa ese código sin mirar la geometría", () => {
    const z = { ...zonaChica("d", PUNTOS.barrioItalia), zonaPRC: "UpR y ECr" };
    expect(evaluarZona(perfil("bar"), z).permitido).toBe(true);
  });

  it("fuera de Providencia: ambiguo y deriva a la DOM", () => {
    const r = evaluarZona(perfil("restaurante"), zonaChica("e", PUNTOS.santiagoCentro));
    expect(r.permitido).toBe("ambiguo");
    expect(r.razon).toContain("DOM");
  });

  it("una zona grande que mezcla zonas PRC con reglas distintas no se afirma", () => {
    // 600 m alrededor de Los Leones cruza UpEC y zonas residenciales.
    const r = evaluarZona(perfil("bar"), zonaChica("f", PUNTOS.providenciaLosLeones, 600));
    expect(r.permitido).toBe("ambiguo");
    expect(r.razon).toContain("otras zonas del PRC");
    expect(r.evidencia.some((e) => e.dato.startsWith("Parte de la zona en"))).toBe(true);
  });

  it("la interpretación del giro queda declarada en la evidencia", () => {
    const r = evaluarZona(perfil("heladeria"), zonaChica("g", PUNTOS.providenciaLosLeones));
    expect(r.evidencia.some((e) => e.dato.startsWith("Asimilación del giro"))).toBe(true);
  });
});

describe("integración con el motor", () => {
  it("la zona donde el giro está prohibido sale de la lista y queda en descartadas", () => {
    const zonas = [
      zonaChica("los-leones", PUNTOS.providenciaLosLeones),
      zonaChica("pocuro", PUNTOS.pocuroHolanda),
      zonaChica("barrio-italia", PUNTOS.barrioItalia),
    ];
    const p = perfil("bar");
    const resultados = [
      ...evaluarNormativa(p, zonas),
      ...(["demanda", "competencia", "costo", "acceso_metro"] as const).flatMap((d) => crearEvaluadorMock(d)(p, zonas)),
    ];
    const ranking = calcularRanking(p, zonas, resultados);
    expect(ranking.todas.map((z) => z.zona)).toEqual(["los-leones"]);
    expect(ranking.descartadas.map((d) => d.zona).sort()).toEqual(["barrio-italia", "pocuro"]);
    const italia = ranking.descartadas.find((d) => d.zona === "barrio-italia")!;
    expect(italia.normativa.razon).toContain("cuadro 32");
    expect(italia.puntajeSinFiltro).toBeGreaterThan(0);
  });
});

describe("calcularSello", () => {
  it("en UpEC incluye bar y cafetería, y excluye supermercado y discoteca", () => {
    const s = calcularSello({ coordenadas: PUNTOS.providenciaLosLeones });
    expect(s.zonaPRC).toBe("UpEC");
    expect(s.girosPermitidos).toEqual(expect.arrayContaining(["bar", "cafeteria", "restaurante", "panaderia"]));
    expect(s.girosPermitidos).not.toContain("supermercado");
    expect(s.girosPermitidos).not.toContain("discoteca");
    expect(s.girosPermitidos).not.toContain("banco"); // condicionado: no entra al sello
    expect(s.fuente.detalle).toContain("cuadro 37");
    expect(s.advertencia).toBe("La confirmación final corresponde a la DOM");
  });

  it("en UR casi nada comercial entra al sello", () => {
    const s = calcularSello({ coordenadas: PUNTOS.barrioItalia });
    expect(s.zonaPRC).toBe("UR");
    expect(s.girosPermitidos.sort()).toEqual(["jardin_infantil", "sede_social"]);
  });

  it("fuera de la comuna el sello va vacío", () => {
    const s = calcularSello({ coordenadas: PUNTOS.santiagoCentro });
    expect(s.zonaPRC).toBe("");
    expect(s.girosPermitidos).toEqual([]);
  });
});
