import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";

// Forma de data/tramites.json según el contrato `Tramite` de docs/CONTRATOS.md (T1 de AGENTS.md).
const CONDICIONES = [
  "vende_alcohol",
  "elabora_alimentos",
  "vende_alimentos_envasados",
  "atiende_publico",
  "obras_o_cambio_destino",
  "publicidad_exterior",
] as const;

const fuente = z
  .object({
    nombre: z.string().min(1),
    detalle: z.string().min(1).optional(),
    url: z.string().url(),
    fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();

const conFuente = z.object({ texto: z.string().min(1), fuente }).strict();

const tramite = z
  .object({
    id: z.string().regex(/^[a-z0-9_]+$/),
    nombre: z.string().min(1),
    institucion: z.string().min(1),
    paraQue: z.string().min(1),
    requisitos: z.array(z.string().min(1)).min(1),
    dondeSeHace: z.object({ canal: z.enum(["en_linea", "presencial"]), url: z.string().url().optional() }).strict(),
    dependeDe: z.array(z.string()),
    activadoPor: z
      .object({
        condiciones: z.array(z.enum(CONDICIONES)).min(1).optional(),
        girosNormativa: z.array(z.string()).min(1).optional(),
        siempre: z.literal(true).optional(),
      })
      .strict()
      .refine((a) => a.siempre || a.condiciones || a.girosNormativa, "activadoPor vacío"),
    plazo: conFuente.optional(),
    costo: conFuente.optional(),
    fuente,
    ambito: z.enum(["nacional", "municipal"]),
    general: z
      .object({ institucion: z.string().min(1), paraQue: z.string().min(1).optional(), requisitos: z.array(z.string().min(1)) })
      .strict()
      .optional(),
    soloEnComuna: z.literal(true).optional(),
  })
  .strict();

const archivo = z
  .object({
    version: z.literal(1),
    comuna: z.literal("Providencia"),
    datoDeEjemplo: z.literal(false),
    advertencia: z.literal("Guía referencial: la confirmación final corresponde a la municipalidad y a cada institución"),
    tramites: z.array(tramite).min(1),
  })
  .strict();

const leer = (ruta: string) => JSON.parse(readFileSync(join(process.cwd(), "data", ruta), "utf8"));
const datos = archivo.parse(leer("tramites.json"));
const girosPrc = new Set((leer("prc-usos.json").giros as { codigo: string }[]).map((g) => g.codigo));

describe("data/tramites.json", () => {
  it("cumple la forma del contrato Tramite", () => {
    expect(datos.tramites.length).toBeGreaterThan(0);
  });

  it("los ids son únicos", () => {
    const ids = datos.tramites.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("dependeDe apunta a trámites que existen, sin ciclos", () => {
    const porId = new Map(datos.tramites.map((t) => [t.id, t]));
    for (const t of datos.tramites) for (const d of t.dependeDe) expect(porId.has(d), `${t.id} → ${d}`).toBe(true);

    const estado = new Map<string, "visitando" | "listo">();
    const visitar = (id: string, camino: string[]) => {
      if (estado.get(id) === "listo") return;
      if (estado.get(id) === "visitando") throw new Error(`ciclo: ${[...camino, id].join(" → ")}`);
      estado.set(id, "visitando");
      for (const d of porId.get(id)!.dependeDe) visitar(d, [...camino, id]);
      estado.set(id, "listo");
    };
    for (const t of datos.tramites) expect(() => visitar(t.id, [])).not.toThrow();
  });

  it("los girosNormativa existen en prc-usos.json", () => {
    for (const t of datos.tramites)
      for (const g of t.activadoPor.girosNormativa ?? []) expect(girosPrc.has(g), `${t.id}: ${g}`).toBe(true);
  });

  it("hay trámites que todo negocio necesita y otros que se activan por condición", () => {
    expect(datos.tramites.some((t) => t.activadoPor.siempre)).toBe(true);
    expect(datos.tramites.some((t) => t.activadoPor.condiciones?.includes("vende_alcohol"))).toBe(true);
  });

  it("los municipales tienen versión general sin datos de Providencia, o son propios de la comuna", () => {
    for (const t of datos.tramites.filter((x) => x.ambito === "municipal")) {
      expect(Boolean(t.general) !== Boolean(t.soloEnComuna), t.id).toBe(true);
      const texto = JSON.stringify(t.general ?? {});
      expect(texto, t.id).not.toMatch(/providencia|catastro\./i);
    }
  });
});
