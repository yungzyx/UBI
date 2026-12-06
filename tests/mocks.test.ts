import { describe, expect, it } from "vitest";
import { z } from "zod";
import { FACTORES } from "@/lib/factores";
import type {
  AvisoConSello,
  Deliberacion,
  FactorId,
  Evidencia,
  Fuente,
  Perfil,
  PlanTramites,
  ResultadoAnalisis,
  ResultadoEvaluador,
  ResultadoNormativa,
  Zona,
  ZonaDescartada,
  ZonaRankeada,
} from "@/lib/types";
// Se valida lo que carga la app (src/lib/mock.ts), que completa con 0 los factores nuevos.
import { resultadoAnalisisMock as resultadoMock } from "@/lib/mock";
import avisosMock from "../data/mock/avisos.json";
import zonasMock from "../data/mock/zonas.json";
import planTramitesMock from "../data/mock/plan-tramites.json";

const lngLat = z.tuple([z.number(), z.number()]);
const posicion = z.array(z.number()).min(2);

const fuente: z.ZodType<Fuente> = z.strictObject({
  nombre: z.string().min(1),
  detalle: z.string().optional(),
  url: z.string().optional(),
  fecha: z.iso.date(),
});

const dimension = z.enum(["normativa", ...FACTORES]);
const pesosPonderados = z.strictObject(Object.fromEntries(FACTORES.map((f) => [f, z.number()])) as Record<FactorId, z.ZodNumber>);
const puntaje = z.number().min(0).max(100);

const perfil: z.ZodType<Perfil> = z.strictObject({
  giro: z.string(),
  descripcionGiro: z.string(),
  publicoObjetivo: z.array(z.string()),
  presupuestoArriendoMensualCLP: z.number().optional(),
  superficieMinM2: z.number().optional(),
  pesos: pesosPonderados,
  factores: z.strictObject({
    parametros: z.strictObject({
      demanda: z.strictObject({ publicos: z.array(z.string()), radioM: z.number() }).optional(),
      atractores: z.strictObject({ etiquetas: z.array(z.string()), radioM: z.number() }).optional(),
      competencia: z
        .strictObject({ etiquetas: z.array(z.string()), radioM: z.number(), sentido: z.enum(["evitar", "agrupar"]) })
        .optional(),
    }),
    justificacion: z.partialRecord(z.enum(FACTORES as [FactorId, ...FactorId[]]), z.string()),
    giroNormativa: z.string().optional(),
    origen: z.enum(["llm", "generico"]),
  }),
  textoOriginal: z.string(),
});

const zona: z.ZodType<Zona> = z.strictObject({
  id: z.string(),
  nombre: z.string().optional(),
  geometria: z.union([
    z.object({ type: z.literal("Polygon"), coordinates: z.array(z.array(posicion)) }),
    z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(z.array(posicion))) }),
  ]),
  centroide: lngLat,
  zonaPRC: z.string().optional(),
});

const evidencia: z.ZodType<Evidencia> = z.strictObject({
  dato: z.string(),
  valor: z.union([z.number(), z.string()]),
  unidad: z.string().optional(),
  fuente,
});

const resultadoEvaluadorShape = {
  zona: z.string(),
  dimension,
  puntaje,
  evidencia: z.array(evidencia),
  fuente: z.array(fuente).min(1),
  sinDato: z.literal(true).optional(),
};
const resultadoEvaluador: z.ZodType<ResultadoEvaluador> = z.strictObject(resultadoEvaluadorShape);

const resultadoNormativa: z.ZodType<ResultadoNormativa> = z.strictObject({
  ...resultadoEvaluadorShape,
  dimension: z.literal("normativa"),
  permitido: z.union([z.literal(true), z.literal(false), z.literal("ambiguo")]),
  razon: z.string(),
  articulo: z.string().optional(),
});

const zonaRankeada: z.ZodType<ZonaRankeada> = z.strictObject({
  zona: z.string(),
  puntajeFinal: puntaje,
  puntajes: pesosPonderados,
  normativa: resultadoNormativa,
  resultados: z.array(resultadoEvaluador),
});

const zonaDescartada: z.ZodType<ZonaDescartada> = z.strictObject({
  zona: z.string(),
  normativa: resultadoNormativa,
  puntajeSinFiltro: puntaje,
  posicionSinFiltro: z.number().int().min(1),
  puntajes: pesosPonderados,
});

const cita = z.strictObject({ zona: z.string(), texto: z.string(), citas: z.array(fuente) });

const deliberacion: z.ZodType<Deliberacion> = z.strictObject({
  intervenciones: z.array(
    z.strictObject({
      departamento: dimension,
      zona: z.string(),
      postura: z.enum(["a_favor", "en_contra", "neutral"]),
      texto: z.string().min(1),
      citas: z.array(fuente).min(1),
    }),
  ),
  resumen: z.strictObject({ zonaGanadora: z.string(), texto: z.string().min(1), citas: z.array(fuente).min(1) }),
  origen: z.enum(["llm", "plantilla", "mixto"]),
});

const resultadoAnalisis: z.ZodType<ResultadoAnalisis> = z.strictObject({
  perfil,
  zonas: z.array(zona),
  top: z.array(zonaRankeada),
  todas: z.array(zonaRankeada),
  descartadas: z.array(zonaDescartada),
  finalistas: z.array(z.string()).max(8),
  explicacion: z.strictObject({ porZona: z.array(cita), descartadaDestacada: cita.optional() }),
  deliberacion: deliberacion.optional(),
});

const avisoConSello: z.ZodType<AvisoConSello> = z.strictObject({
  id: z.string(),
  direccion: z.string(),
  rolSII: z.string().optional(),
  coordenadas: lngLat,
  superficieM2: z.number().positive(),
  precioArriendoMensualCLP: z.number().positive(),
  usoActual: z.string(),
  fotos: z.array(z.string()),
  contacto: z.string(),
  datoDeEjemplo: z.boolean(),
  origen: z.strictObject({ portal: z.string(), url: z.string(), fecha: z.string() }).optional(),
  descripcion: z.string().optional(),
  zona: z.string(),
  sello: z.strictObject({
    girosPermitidos: z.array(z.string()),
    zonaPRC: z.string(),
    fuente,
    advertencia: z.literal("La confirmación final corresponde a la DOM"),
  }),
  calce: puntaje,
});

const condicionNegocio = z.enum(["vende_alcohol", "elabora_alimentos", "vende_alimentos_envasados", "atiende_publico", "obras_o_cambio_destino", "publicidad_exterior"]);
const conFuente = z.strictObject({ texto: z.string().min(1), fuente });
const planTramites: z.ZodType<PlanTramites> = z.strictObject({
  zona: z.string(),
  giroNormativa: z.string().optional(),
  normativa: z.strictObject({
    permitido: z.union([z.boolean(), z.literal("ambiguo")]),
    razon: z.string().min(1),
    articulo: z.string().optional(),
    fuente: z.array(fuente).min(1),
  }),
  condiciones: z.array(z.strictObject({ id: condicionNegocio, estado: z.enum(["si", "no", "a_confirmar"]), justificacion: z.string().min(1) })).length(6),
  pasos: z.array(
    z.strictObject({
      id: z.string(),
      nombre: z.string(),
      institucion: z.string(),
      paraQue: z.string(),
      requisitos: z.array(z.string()),
      dondeSeHace: z.strictObject({ canal: z.enum(["en_linea", "presencial"]), url: z.string().optional() }),
      dependeDe: z.array(z.string()),
      activadoPor: z.strictObject({
        condiciones: z.array(condicionNegocio).optional(),
        girosNormativa: z.array(z.string()).optional(),
        siempre: z.literal(true).optional(),
      }),
      plazo: conFuente.optional(),
      costo: conFuente.optional(),
      fuente,
      aplica: z.enum(["si", "puede_aplicar"]),
      porque: z.string().min(1),
      explicacion: z.string().optional(),
    }),
  ),
  soluciones: z.array(z.strictObject({ problema: z.string().min(1), propuesta: z.string().min(1), citas: z.array(fuente).min(1) })),
  consultaDOM: z.strictObject({ texto: z.string().min(1), citas: z.array(fuente).min(1) }).optional(),
  advertencia: z.literal("Guía referencial: la confirmación final corresponde a la municipalidad y a cada institución"),
  origen: z.enum(["llm", "plantilla"]),
});

const esMock = (f: Fuente) => /mock/i.test(f.nombre) && /dato de ejemplo/i.test(f.nombre);

describe("mocks de data/mock", () => {
  const zonas = z.array(zona).min(6).max(10).parse(zonasMock);
  const resultado = resultadoAnalisis.parse(resultadoMock);
  const avisos = z.array(avisoConSello).length(5).parse(avisosMock);
  const ids = new Set(zonas.map((zn) => zn.id));

  it("zonas.json trae 6 a 10 hexágonos en Santiago", () => {
    for (const zn of zonas) {
      const [lng, lat] = zn.centroide;
      expect(lng).toBeGreaterThan(-70.85);
      expect(lng).toBeLessThan(-70.45);
      expect(lat).toBeGreaterThan(-33.65);
      expect(lat).toBeLessThan(-33.3);
      expect(zn.geometria.type).toBe("Polygon");
      if (zn.geometria.type === "Polygon") expect(zn.geometria.coordinates[0]).toHaveLength(7);
    }
  });

  it("resultado-analisis.json tiene top 3 ordenado y coherente con todas", () => {
    expect(resultado.top).toHaveLength(3);
    const ordenadas = [...resultado.todas].sort((a, b) => b.puntajeFinal - a.puntajeFinal);
    expect(resultado.top.map((r) => r.zona)).toEqual(ordenadas.slice(0, 3).map((r) => r.zona));
    const suma = Object.values(resultado.perfil.pesos).reduce((s, p) => s + p, 0);
    expect(suma).toBeCloseTo(1);
    for (const r of [...resultado.todas, ...resultado.descartadas]) expect(ids.has(r.zona)).toBe(true);
  });

  it("resultado-analisis.json trae las geometrías de todas las zonas evaluadas", () => {
    expect(resultado.zonas).toEqual(zonas);
    const evaluadas = new Set(resultado.zonas.map((zn) => zn.id));
    for (const r of [...resultado.todas, ...resultado.descartadas]) expect(evaluadas.has(r.zona)).toBe(true);
  });

  it("incluye una zona descartada por normativa con artículo y explicación", () => {
    expect(resultado.descartadas.length).toBeGreaterThanOrEqual(1);
    const [d] = resultado.descartadas;
    expect(d.normativa.permitido).toBe(false);
    expect(d.normativa.articulo).toBeTruthy();
    expect(d.normativa.razon).toBeTruthy();
    expect(resultado.explicacion.descartadaDestacada?.zona).toBe(d.zona);
    expect(resultado.todas.some((r) => r.zona === d.zona)).toBe(false);
  });

  it("todas las fuentes están marcadas como mock", () => {
    const fuentes: Fuente[] = [
      ...resultado.todas.flatMap((r) => [...r.normativa.fuente, ...r.resultados.flatMap((x) => [...x.fuente, ...x.evidencia.map((e) => e.fuente)])]),
      ...resultado.descartadas.flatMap((d) => d.normativa.fuente),
      ...resultado.explicacion.porZona.flatMap((p) => p.citas),
      ...avisos.map((a) => a.sello.fuente),
    ];
    expect(fuentes.length).toBeGreaterThan(0);
    for (const f of fuentes) expect(esMock(f)).toBe(true);
  });

  it("resultado-analisis.json trae una deliberación del top con todos los departamentos elegidos", () => {
    const d = resultado.deliberacion!;
    const top = resultado.top.map((r) => r.zona);
    expect(d.resumen.zonaGanadora).toBe(top[0]);
    const elegidos = FACTORES.filter((f) => resultado.perfil.pesos[f] > 0);
    for (const zonaId of top) {
      const deptos = d.intervenciones.filter((i) => i.zona === zonaId).map((i) => i.departamento);
      expect(new Set(deptos)).toEqual(new Set([...elegidos, "normativa"]));
    }
    for (const f of [...d.intervenciones.flatMap((i) => i.citas), ...d.resumen.citas]) expect(esMock(f)).toBe(true);
  });

  it("avisos.json trae 5 avisos de ejemplo ordenados por calce y en zonas conocidas", () => {
    expect(avisos.map((a) => a.calce)).toEqual([...avisos.map((a) => a.calce)].sort((a, b) => b - a));
    for (const a of avisos) expect(ids.has(a.zona)).toBe(true);
  });
  it("plan-tramites.json cumple PlanTramites, en una zona conocida, ordenado por dependencias y con fuentes mock", () => {
    const plan = planTramites.parse(planTramitesMock);
    expect(ids.has(plan.zona)).toBe(true);
    const orden = plan.pasos.map((p) => p.id);
    for (const p of plan.pasos) for (const d of p.dependeDe) if (orden.includes(d)) expect(orden.indexOf(d)).toBeLessThan(orden.indexOf(p.id));
    const fuentes = [
      ...plan.normativa.fuente,
      ...plan.pasos.flatMap((p) => [p.fuente, ...(p.plazo ? [p.plazo.fuente] : []), ...(p.costo ? [p.costo.fuente] : [])]),
      ...plan.soluciones.flatMap((s) => s.citas),
      ...(plan.consultaDOM?.citas ?? []),
    ];
    for (const f of fuentes) expect(esMock(f)).toBe(true);
  });
});
