import { z } from "zod";

const FechaISO = z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/, "fecha ISO (YYYY-MM-DD)");

export const FuenteSchema = z.object({
  nombre: z.string().min(1),
  detalle: z.string().min(1).optional(),
  url: z.string().url().optional(),
  fecha: FechaISO,
});

export const PermitidoSchema = z.union([z.literal(true), z.literal(false), z.literal("ambiguo")]);

export const ReglaUsoSchema = z
  .object({
    giro: z.string().min(1),
    permitido: PermitidoSchema,
    razon: z.string().min(1),
    articulo: z.string().min(1).optional(),
  })
  .refine((r) => r.permitido === "ambiguo" || r.articulo !== undefined, {
    message: "una regla permitida o prohibida debe citar su artículo",
    path: ["articulo"],
  });

export const ZonaUsosSchema = z.object({
  codigo: z.string().min(1),
  nombre: z.string().min(1).optional(),
  fuente: FuenteSchema.optional(),
  usos: z.array(ReglaUsoSchema),
});

export const GiroSchema = z.object({
  codigo: z.string().min(1),
  nombre: z.string().min(1),
});

export const TablaUsosSchema = z
  .object({
    version: z.literal(1),
    comuna: z.string().min(1),
    datoDeEjemplo: z.boolean(),
    fuente: FuenteSchema,
    giros: z.array(GiroSchema),
    zonas: z.array(ZonaUsosSchema),
  })
  .superRefine((t, ctx) => {
    const giros = new Set<string>();
    t.giros.forEach((g, i) => {
      if (giros.has(g.codigo)) ctx.addIssue({ code: "custom", message: `giro duplicado: ${g.codigo}`, path: ["giros", i, "codigo"] });
      giros.add(g.codigo);
    });
    const zonas = new Set<string>();
    t.zonas.forEach((z, i) => {
      if (zonas.has(z.codigo)) ctx.addIssue({ code: "custom", message: `zona duplicada: ${z.codigo}`, path: ["zonas", i, "codigo"] });
      zonas.add(z.codigo);
      const usados = new Set<string>();
      z.usos.forEach((u, j) => {
        const path = ["zonas", i, "usos", j, "giro"];
        if (!giros.has(u.giro)) ctx.addIssue({ code: "custom", message: `giro no declarado en giros: ${u.giro}`, path });
        if (usados.has(u.giro)) ctx.addIssue({ code: "custom", message: `regla duplicada para ${u.giro} en ${z.codigo}`, path });
        usados.add(u.giro);
      });
    });
  });

export type TablaUsos = z.infer<typeof TablaUsosSchema>;
export type ZonaUsos = z.infer<typeof ZonaUsosSchema>;
export type ReglaUso = z.infer<typeof ReglaUsoSchema>;

export function parsearTablaUsos(datos: unknown): TablaUsos {
  return TablaUsosSchema.parse(datos);
}
