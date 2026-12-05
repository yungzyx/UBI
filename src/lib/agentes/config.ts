import type { DimensionPonderada } from "@/lib/types";

export interface GiroDemo {
  codigo: string;
  nombre: string;
  descripcion: string;
  palabrasClave: string[];
  publicoPorDefecto: string[];
  pesosPorDefecto: Record<DimensionPonderada, number>;
}

export interface PublicoObjetivo {
  codigo: string;
  palabrasClave: string[];
}

export interface ConfigDemo {
  comuna: string;
  giroPorDefecto: string;
  giros: Record<string, GiroDemo>;
  publicos: PublicoObjetivo[];
}

export const GIROS: Record<string, GiroDemo> = {
  cafeteria: {
    codigo: "cafeteria",
    nombre: "cafetería",
    descripcion: "Cafetería",
    palabrasClave: ["cafeteria", "cafe", "coffee", "barista", "pasteleria"],
    publicoPorDefecto: ["trabajadores_oficina", "residentes"],
    pesosPorDefecto: { demanda: 0.35, competencia: 0.25, costo: 0.2, accesibilidad: 0.2 },
  },
  panaderia: {
    codigo: "panaderia",
    nombre: "panadería",
    descripcion: "Panadería de barrio",
    palabrasClave: ["panaderia", "pan", "amasanderia", "hallulla", "marraqueta"],
    publicoPorDefecto: ["residentes", "familias_jovenes"],
    pesosPorDefecto: { demanda: 0.4, competencia: 0.25, costo: 0.2, accesibilidad: 0.15 },
  },
  jardin_infantil: {
    codigo: "jardin_infantil",
    nombre: "jardín infantil",
    descripcion: "Jardín infantil",
    palabrasClave: ["jardin infantil", "jardin", "sala cuna", "parvulos", "kinder"],
    publicoPorDefecto: ["familias_jovenes"],
    pesosPorDefecto: { demanda: 0.45, competencia: 0.2, costo: 0.15, accesibilidad: 0.2 },
  },
};

export const PUBLICOS: PublicoObjetivo[] = [
  { codigo: "familias_jovenes", palabrasClave: ["familias jovenes", "familias", "familia", "padres", "mamas", "papas"] },
  { codigo: "ninos", palabrasClave: ["ninos", "ninas", "guaguas"] },
  { codigo: "estudiantes", palabrasClave: ["estudiantes", "universitarios", "universidad", "escolares", "colegio"] },
  { codigo: "trabajadores_oficina", palabrasClave: ["oficina", "oficinistas", "trabajadores", "ejecutivos", "profesionales"] },
  { codigo: "adultos_mayores", palabrasClave: ["adultos mayores", "tercera edad", "jubilados"] },
  { codigo: "residentes", palabrasClave: ["vecinos", "barrio", "residentes"] },
  { codigo: "turistas", palabrasClave: ["turistas", "turismo", "visitantes"] },
];

export const CONFIG_DEMO: ConfigDemo = {
  comuna: process.env.UBI_COMUNA_DEMO?.trim() || "Ñuñoa",
  giroPorDefecto: process.env.UBI_GIRO_DEMO?.trim() || "cafeteria",
  giros: GIROS,
  publicos: PUBLICOS,
};

export function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
