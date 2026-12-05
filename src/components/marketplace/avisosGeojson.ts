import { z } from "zod";
import type { Aviso } from "@/lib/types";

export type AvisoFuente = Aviso & { zonaPRC?: string };

const propiedadesAviso = z.object({
  id: z.string().min(1),
  direccion: z.string().min(1),
  rolSII: z.string().optional(),
  superficieM2: z.number().positive(),
  precioArriendoMensualCLP: z.number().positive(),
  usoActual: z.string().min(1),
  fotos: z.array(z.string()),
  contacto: z.string().min(1),
  datoDeEjemplo: z.literal(true),
  zonaPRC: z.string().min(1).optional(),
});

const featureAviso = z.object({
  type: z.literal("Feature"),
  geometry: z.object({ type: z.literal("Point"), coordinates: z.tuple([z.number(), z.number()]) }),
  properties: propiedadesAviso,
});

export const esquemaAvisosGeojson = z.object({
  type: z.literal("FeatureCollection"),
  features: z.array(featureAviso),
});

export function parsearAvisosGeojson(json: unknown): AvisoFuente[] {
  return esquemaAvisosGeojson
    .parse(json)
    .features.map((f) => ({ ...f.properties, coordenadas: f.geometry.coordinates }));
}
