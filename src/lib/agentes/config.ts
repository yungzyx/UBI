import { tablaUsos } from "@/lib/normativa";

export interface PublicoObjetivo {
  codigo: string;
  palabrasClave: string[];
}

/** Fila de la tabla de usos del PRC (data/prc-usos.json) y las palabras que la nombran sin ambigüedad. */
export interface GiroNormativa {
  codigo: string;
  nombre: string;
  palabrasClave: string[];
}

export interface ConfigDemo {
  comuna: string;
  publicos: PublicoObjetivo[];
  girosNormativa: GiroNormativa[];
}

/**
 * Palabras con que el texto nombra una fila de la tabla de usos. Solo sirven sin IA, para que la
 * normativa no quede «ambigua» cuando el usuario dice literalmente «restaurante» o «bar». No es un
 * catálogo de negocios: no fija pesos ni factores.
 */
const PALABRAS_GIRO_NORMATIVA: Record<string, string[]> = {
  restaurante: ["restaurante", "restaurantes", "restoran", "picada", "bistro"],
  cafeteria: ["cafeteria", "cafe", "salon de te"],
  jardin_infantil: ["jardin infantil", "sala cuna"],
  bar: ["bar", "pub", "cantina", "cerveceria"],
  botilleria: ["botilleria", "botillerias"],
  panaderia: ["panaderia", "pasteleria"],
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
  publicos: PUBLICOS,
  girosNormativa: tablaUsos.giros.map((g) => ({
    codigo: g.codigo,
    nombre: g.nombre,
    palabrasClave: PALABRAS_GIRO_NORMATIVA[g.codigo] ?? [],
  })),
};

export function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
