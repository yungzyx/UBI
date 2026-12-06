import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  CLASES_EQUIPAMIENTO,
  actividadSii,
  actividadesSii,
  buscarGiro,
  catalogo,
  clasePorCodigoSii,
} from "@/lib/normativa/giros";

const giro = z.strictObject({
  id: z.string().regex(/^[a-z_]+$/),
  nombre: z.string().min(1),
  sinonimos: z.array(z.string().min(1)),
  clase: z.enum(CLASES_EQUIPAMIENTO),
  asimilacion: z.enum(["explicita", "interpretacion"]),
  textoOguc: z.string().min(1),
  sii: z.array(z.string().regex(/^\d{6}$/)).min(1),
  osm: z.array(z.string().regex(/^[a-z_:]+=[a-z_]+$/)).min(1),
});

describe("catálogo de giros", () => {
  it("cada giro cumple el esquema y los ids no se repiten", () => {
    for (const g of catalogo.giros) giro.parse(g);
    const ids = catalogo.giros.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("las 10 clases del art. 2.1.33 OGUC están nombradas", () => {
    expect(Object.keys(catalogo.clases).sort()).toEqual([...CLASES_EQUIPAMIENTO].sort());
  });

  it("todo código SII del catálogo existe en el listado oficial", () => {
    const faltantes = catalogo.giros.flatMap((g) => g.sii.filter((c) => !actividadSii(c)).map((c) => `${g.id}:${c}`));
    expect(faltantes).toEqual([]);
  });

  it("la clase del catálogo coincide con la regla por código SII", () => {
    const distintos = catalogo.giros.flatMap((g) =>
      g.sii.filter((c) => clasePorCodigoSii(c) !== g.clase).map((c) => `${g.id}:${c}→${clasePorCodigoSii(c)}`),
    );
    expect(distintos).toEqual([]);
  });
});

describe("listado SII", () => {
  it("trae los 21 rubros y códigos únicos de 6 dígitos", () => {
    const codigos = actividadesSii.actividades.map((a) => a.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
    expect(new Set(actividadesSii.actividades.map((a) => a.rubro)).size).toBe(21);
    expect(actividadesSii.total).toBe(codigos.length);
  });

  it("todo el comercio minorista y los servicios de comida tienen clase", () => {
    const sinClase = actividadesSii.actividades
      .filter((a) => /^(45|47|56|85|86|93|96)/.test(a.codigo))
      .filter((a) => !clasePorCodigoSii(a.codigo));
    expect(sinClase).toEqual([]);
  });

  it("la industria y la agricultura no son equipamiento", () => {
    expect(clasePorCodigoSii("011101")).toBeUndefined();
    expect(clasePorCodigoSii("101011")).toBeUndefined();
  });
});

describe("buscarGiro", () => {
  it.each([
    ["Quiero abrir una cafetería para familias jóvenes", "cafeteria"],
    ["un café de especialidad", "cafeteria"],
    ["una peluquería y barbería", "peluqueria"],
    ["Clínica dental en Providencia", "centro_medico"],
    ["un gym", "gimnasio"],
    ["minimarket de barrio", "almacen"],
  ])("«%s» → %s", (texto, id) => {
    expect(buscarGiro(texto)?.id).toBe(id);
  });

  it("sin calce devuelve undefined", () => {
    expect(buscarGiro("fábrica de cohetes")).toBeUndefined();
  });
});
