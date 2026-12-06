import { describe, expect, it } from "vitest";
import datosReales from "../../data/prc-usos.json";
import {
  ADVERTENCIA_SELLO,
  PUNTAJE_NORMATIVA,
  SIN_ZONA_PRC,
  calcularSello,
  consultarRegla,
  crearEvaluadorNormativa,
  evaluarNormativa,
  parsearTablaUsos,
} from "@/lib/normativa";
import { TABLA_INVENTADA, perfil, zona } from "./fixture-usos";

const tabla = parsearTablaUsos(TABLA_INVENTADA);
const evaluar = crearEvaluadorNormativa(tabla);

describe("evaluarNormativa (fixture inventado)", () => {
  it("permitido: puntaje 100, artículo y fuente con el artículo", () => {
    const [r] = evaluar(perfil("cafeteria"), [zona("a", "ZF-1")]);
    expect(r).toMatchObject({ zona: "a", dimension: "normativa", permitido: true, puntaje: 100, articulo: "Art. 1 (inventado)" });
    expect(r.fuente).toEqual([{ ...TABLA_INVENTADA.fuente, detalle: "Art. 1 (inventado)" }]);
    expect(r.evidencia[0]).toMatchObject({ valor: "permitido", fuente: r.fuente[0] });
    expect(r.razon).toContain("dato de ejemplo");
  });

  it("prohibido: puntaje 0, artículo citado y fuente propia de la zona", () => {
    const [r] = evaluar(perfil("cafeteria"), [zona("b", "ZF-2")]);
    expect(r).toMatchObject({ permitido: false, puntaje: 0, articulo: "Art. 2 (inventado)" });
    expect(r.razon).toContain("prohibido");
    expect(r.evidencia[1]).toMatchObject({ dato: "Razón normativa", valor: r.razon });
    expect(r.fuente[0]).toEqual({ nombre: "PRC Comuna Ficticia, Plano ZF-2 (INVENTADO)", fecha: "2026-02-01", detalle: "Art. 2 (inventado)" });
  });

  it("ambiguo explícito en la tabla: puntaje medio y deriva a la DOM", () => {
    const [r] = evaluar(perfil("jardin_infantil"), [zona("c", "ZF-1")]);
    expect(r).toMatchObject({ permitido: "ambiguo", puntaje: PUNTAJE_NORMATIVA.ambiguo });
    expect(r.puntaje).toBeGreaterThan(0);
    expect(r.puntaje).toBeLessThan(100);
    expect(r.razon).toContain("DOM");
    expect(r.articulo).toBeUndefined();
    expect(r.evidencia[1]).toEqual({ dato: "Razón normativa", valor: r.razon, fuente: r.fuente[0] });
  });

  it("giro sin regla en la zona: ambiguo, nunca true", () => {
    const [r] = evaluar(perfil("panaderia"), [zona("d", "ZF-2")]);
    expect(r.permitido).toBe("ambiguo");
    expect(r.razon).toContain("DOM");
  });

  it("giro desconocido para la tabla: ambiguo", () => {
    const [r] = evaluar(perfil("botilleria"), [zona("e", "ZF-1")]);
    expect(r.permitido).toBe("ambiguo");
  });

  it("zona sin zonaPRC: ambiguo con puntaje medio", () => {
    const [r] = evaluar(perfil("cafeteria"), [zona("f", undefined), zona("g", "  ")])
      .filter((x) => x.zona === "f");
    expect(r).toMatchObject({ permitido: "ambiguo", puntaje: 50 });
    expect(r.razon).toContain("no tiene una zona del PRC");
    expect(r.evidencia[0].dato).toContain("sin asignar");
  });

  it("zonaPRC que no está en la tabla: ambiguo", () => {
    const [r] = evaluar(perfil("cafeteria"), [zona("h", "ZX-9")]);
    expect(r.permitido).toBe("ambiguo");
    expect(r.razon).toContain("ZX-9");
  });

  it("devuelve un resultado por zona, en orden", () => {
    const rs = evaluar(perfil("cafeteria"), [zona("a", "ZF-1"), zona("b", "ZF-2"), zona("c", undefined)]);
    expect(rs.map((r) => [r.zona, r.permitido])).toEqual([["a", true], ["b", false], ["c", "ambiguo"]]);
  });
});

describe("evaluarNormativa sin fila de la tabla de usos", () => {
  it("un negocio sin giroNormativa queda ambiguo y se deriva a la DOM, aunque la zona prohíba otros usos", () => {
    const sinFila = { ...perfil("cafeteria"), descripcionGiro: "Tienda de zapatos" };
    delete sinFila.factores.giroNormativa;
    const [r] = evaluar(sinFila, [zona("z", "ZF-2")]);
    expect(r.permitido).toBe("ambiguo");
    expect(r.razon).toContain("«Tienda de zapatos»");
    expect(r.razon).toContain("DOM");
    expect(r.evidencia[0].dato).toBe("Uso de suelo para Tienda de zapatos en zona PRC ZF-2");
  });
});

describe("calcularSello (fixture inventado)", () => {
  const zonas = [zona("a", "ZF-1", 0, 0), zona("b", "ZF-2", 2, 0), zona("c", undefined, 4, 0)];

  it("por zona: solo los giros permitidos, sin los ambiguos", () => {
    expect(calcularSello({ zonaPRC: "ZF-1" }, tabla)).toEqual({
      girosPermitidos: ["cafeteria", "panaderia"],
      zonaPRC: "ZF-1",
      fuente: TABLA_INVENTADA.fuente,
      advertencia: "La confirmación final corresponde a la DOM",
    });
  });

  it("por coordenadas: ubica la zona y usa su fuente", () => {
    const s = calcularSello([2.5, 0.5], tabla, zonas);
    expect(s.zonaPRC).toBe("ZF-2");
    expect(s.girosPermitidos).toEqual(["jardin_infantil"]);
    expect(s.fuente.nombre).toContain("Plano ZF-2");
    expect(s.advertencia).toBe(ADVERTENCIA_SELLO);
  });

  it("coordenadas fuera de toda zona o zona sin zonaPRC: sin giros permitidos", () => {
    for (const s of [calcularSello([10, 10], tabla, zonas), calcularSello([4.5, 0.5], tabla, zonas), calcularSello({}, tabla)]) {
      expect(s.girosPermitidos).toEqual([]);
      expect(s.zonaPRC).toBe(SIN_ZONA_PRC);
      expect(s.advertencia).toBe("La confirmación final corresponde a la DOM");
    }
  });

  it("respeta hoyos y multipolígonos", () => {
    const conHoyo = { ...zona("m", "ZF-1"), geometria: { type: "MultiPolygon" as const, coordinates: [
      [[[0, 0], [3, 0], [3, 3], [0, 3], [0, 0]], [[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]]],
    ] } };
    expect(calcularSello([0.5, 0.5], tabla, [conHoyo]).zonaPRC).toBe("ZF-1");
    expect(calcularSello([1.5, 1.5], tabla, [conHoyo]).zonaPRC).toBe(SIN_ZONA_PRC);
  });

  it("misma fuente de verdad que el filtro: sello ⇔ evaluador permitido", () => {
    for (const z of ["ZF-1", "ZF-2", "ZX-9", undefined]) {
      const sello = calcularSello({ zonaPRC: z }, tabla);
      for (const g of tabla.giros) {
        const [r] = evaluar(perfil(g.codigo), [zona("x", z)]);
        expect(sello.girosPermitidos.includes(g.codigo)).toBe(r.permitido === true);
        expect(consultarRegla(tabla, z, g.codigo).permitido).toBe(r.permitido);
      }
    }
  });
});

describe("esquema de data/prc-usos.json", () => {
  it("el archivo del repo cumple el esquema", () => {
    expect(() => parsearTablaUsos(datosReales)).not.toThrow();
  });

  it("evaluarNormativa con la tabla del repo nunca da true para zonas sin regla", () => {
    const [r] = evaluarNormativa(perfil("cafeteria"), [zona("a", "ZONA-INEXISTENTE")]);
    expect(r.permitido).toBe("ambiguo");
  });

  it("rechaza reglas permitidas o prohibidas sin artículo", () => {
    const mala = structuredClone(TABLA_INVENTADA);
    delete (mala.zonas[0].usos[0] as { articulo?: string }).articulo;
    expect(() => parsearTablaUsos(mala)).toThrow(/artículo/);
  });

  it("rechaza giros no declarados, zonas duplicadas y fechas no ISO", () => {
    const giro = structuredClone(TABLA_INVENTADA);
    (giro.zonas[0].usos as unknown[]).push({ giro: "otro", permitido: "ambiguo", razon: "x" });
    expect(() => parsearTablaUsos(giro)).toThrow(/no declarado/);
    const dup = structuredClone(TABLA_INVENTADA);
    dup.zonas.push(dup.zonas[0]);
    expect(() => parsearTablaUsos(dup)).toThrow(/duplicada/);
    const fecha = structuredClone(TABLA_INVENTADA);
    fecha.fuente.fecha = "5 de diciembre";
    expect(() => parsearTablaUsos(fecha)).toThrow();
  });
});
