import { z } from "zod";

const FechaISO = z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/, "fecha ISO (YYYY-MM-DD)");

export const FuenteSchema = z.object({
  nombre: z.string().min(1),
  detalle: z.string().min(1).optional(),
  url: z.string().url().optional(),
  fecha: FechaISO,
});

export const VARIABLES_CENSO = [
  "personas_total",
  "personas_0_5",
  "personas_6_13",
  "personas_14_17",
  "personas_18_24",
  "personas_25_44",
  "personas_45_59",
  "personas_60_mas",
  "hogares_total",
  "hogares_con_menores",
] as const;

export type VariableCenso = (typeof VARIABLES_CENSO)[number];

export const VariableCensoSchema = z.object({
  codigo: z.enum(VARIABLES_CENSO),
  nombre: z.string().min(1),
  unidad: z.string().min(1),
  detalle: z.string().min(1).optional(),
});

export const ZonaCensoSchema = z.object({
  zona: z.string().min(1),
  valores: z.record(z.string(), z.number().finite().nonnegative()),
});

export const DemandaIneSchema = z
  .object({
    version: z.literal(1),
    comuna: z.string().min(1),
    datoDeEjemplo: z.boolean(),
    fuente: FuenteSchema,
    variables: z.array(VariableCensoSchema),
    zonas: z.array(ZonaCensoSchema),
  })
  .superRefine((d, ctx) => {
    const variables = new Set<string>();
    d.variables.forEach((v, i) => {
      if (variables.has(v.codigo)) ctx.addIssue({ code: "custom", message: `variable duplicada: ${v.codigo}`, path: ["variables", i, "codigo"] });
      variables.add(v.codigo);
    });
    const zonas = new Set<string>();
    d.zonas.forEach((z, i) => {
      if (zonas.has(z.zona)) ctx.addIssue({ code: "custom", message: `zona duplicada: ${z.zona}`, path: ["zonas", i, "zona"] });
      zonas.add(z.zona);
      for (const codigo of Object.keys(z.valores)) {
        if (!variables.has(codigo)) ctx.addIssue({ code: "custom", message: `variable no declarada: ${codigo}`, path: ["zonas", i, "valores", codigo] });
      }
    });
  });

export type DemandaIne = z.infer<typeof DemandaIneSchema>;

export function parsearDemandaIne(datos: unknown): DemandaIne {
  return DemandaIneSchema.parse(datos);
}
