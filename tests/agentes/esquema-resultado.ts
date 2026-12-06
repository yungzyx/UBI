import { z } from "zod";
import { FACTORES } from "@/lib/factores";
import type { FactorId, ResultadoAnalisis } from "@/lib/types";
import { PerfilSchema } from "@/lib/agentes/interprete";

const fuente = z.strictObject({
  nombre: z.string().min(1),
  detalle: z.string().optional(),
  url: z.string().optional(),
  fecha: z.string().min(1),
});
const dimension = z.enum(["normativa", ...FACTORES]);
const puntaje = z.number().min(0).max(100);
const evidencia = z.strictObject({
  dato: z.string(),
  valor: z.union([z.number(), z.string()]),
  unidad: z.string().optional(),
  fuente,
});
const resultadoShape = { zona: z.string(), dimension, puntaje, evidencia: z.array(evidencia), fuente: z.array(fuente), sinDato: z.literal(true).optional() };
const resultadoEvaluador = z.strictObject(resultadoShape);
const resultadoNormativa = z.strictObject({
  ...resultadoShape,
  dimension: z.literal("normativa"),
  permitido: z.union([z.literal(true), z.literal(false), z.literal("ambiguo")]),
  razon: z.string(),
  articulo: z.string().optional(),
});
const pesos = z.strictObject(Object.fromEntries(FACTORES.map((f) => [f, z.number()])) as Record<FactorId, z.ZodNumber>);
const zonaRankeada = z.strictObject({
  zona: z.string(),
  puntajeFinal: puntaje,
  puntajes: pesos,
  normativa: resultadoNormativa,
  resultados: z.array(resultadoEvaluador),
});
const zonaDescartada = z.strictObject({
  zona: z.string(),
  normativa: resultadoNormativa,
  puntajeSinFiltro: puntaje,
  posicionSinFiltro: z.number().int().min(1),
  puntajes: pesos,
});
const posicion = z.array(z.number()).min(2);
const zona = z.strictObject({
  id: z.string(),
  nombre: z.string().optional(),
  geometria: z.union([
    z.strictObject({ type: z.literal("Polygon"), coordinates: z.array(z.array(posicion)).min(1) }),
    z.strictObject({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(z.array(posicion))).min(1) }),
  ]),
  centroide: z.tuple([z.number(), z.number()]),
  zonaPRC: z.string().optional(),
});
const cita = z.strictObject({ zona: z.string(), texto: z.string().min(1), citas: z.array(fuente).min(1) });

const postura = z.enum(["a_favor", "en_contra", "neutral"]);
const deliberacion = z.strictObject({
  intervenciones: z
    .array(z.strictObject({ departamento: dimension, zona: z.string(), postura, texto: z.string().min(1), citas: z.array(fuente).min(1) }))
    .min(1),
  resumen: z.strictObject({ zonaGanadora: z.string(), texto: z.string().min(1), citas: z.array(fuente).min(1) }),
  origen: z.enum(["llm", "plantilla", "mixto"]),
});

const comparacion = z.strictObject({
  preferencia: z.strictObject({ comunas: z.array(z.string()).min(1), mejor: zonaRankeada.optional() }),
  motor: z.strictObject({ comuna: z.string(), mejor: zonaRankeada }),
  diferencia: z.strictObject({ puntajeFinal: z.number(), porFactor: z.partialRecord(z.enum(FACTORES as [FactorId, ...FactorId[]]), z.number()) }),
  frase: z.string().min(1),
});

export const ResultadoAnalisisSchema = z.strictObject({
  perfil: PerfilSchema,
  zonas: z.array(zona).min(1),
  top: z.array(zonaRankeada).max(3),
  todas: z.array(zonaRankeada),
  descartadas: z.array(zonaDescartada),
  finalistas: z.array(z.string()).max(8),
  explicacion: z.strictObject({ porZona: z.array(cita), descartadaDestacada: cita.optional() }),
  deliberacion: deliberacion.optional(),
  comparacion: comparacion.optional(),
}) satisfies z.ZodType<ResultadoAnalisis>;
