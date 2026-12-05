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
  restaurante: {
    codigo: "restaurante",
    nombre: "restaurante",
    descripcion: "Restaurante",
    palabrasClave: ["restaurante", "restaurantes", "restoran", "comida", "almuerzos", "almuerzo", "cenas", "menu", "cocina", "picada", "bistro"],
    publicoPorDefecto: ["trabajadores_oficina", "residentes"],
    pesosPorDefecto: { demanda: 0.4, competencia: 0.2, costo: 0.2, accesibilidad: 0.2 },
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
  comuna: process.env.UBI_COMUNA_DEMO?.trim() || "Providencia",
  giroPorDefecto: process.env.UBI_GIRO_DEMO?.trim() || "restaurante",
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
