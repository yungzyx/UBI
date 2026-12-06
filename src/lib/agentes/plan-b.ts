import type { ResultadoAnalisis } from "@/lib/types";
import restauranteBarato from "@data/demo-cache/restaurante-barato.json";
import restauranteMetro from "@data/demo-cache/restaurante-metro.json";
import restauranteOficinas from "@data/demo-cache/restaurante-oficinas.json";
import veterinariaAbierta from "@data/demo-cache/veterinaria-abierta.json";
import zapateriaAbierta from "@data/demo-cache/zapateria-abierta.json";
import { normalizarTexto } from "./config";
import { completarVectores } from "@/lib/compat-factores";

export interface CasoDemo {
  id: string;
  texto: string;
  generadoEn: string;
  origen: { perfil: string; explicacion: string; deliberacion?: string };
  resultado: ResultadoAnalisis;
}

// Los casos guardados antes de los 29 factores nuevos traen vectores de 7: se completan con 0.
export const CASOS_DEMO = ([
  restauranteOficinas,
  restauranteMetro,
  restauranteBarato,
  zapateriaAbierta,
  veterinariaAbierta,
] as unknown as CasoDemo[]).map((caso) => ({ ...caso, resultado: completarVectores(caso.resultado) }));

const SIMILITUD_MINIMA = 0.5;

function palabras(texto: string): Set<string> {
  return new Set(
    normalizarTexto(texto)
      .replace(/[^a-z0-9 ]/g, " ")
      .split(" ")
      .filter((p) => p.length > 2),
  );
}

function similitud(a: Set<string>, b: Set<string>): number {
  const comunes = [...a].filter((p) => b.has(p)).length;
  const union = new Set([...a, ...b]).size;
  return union === 0 ? 0 : comunes / union;
}

function clave(texto: string): string {
  return normalizarTexto(texto)
    .replace(/[^a-z0-9,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function casoExacto(texto: string, casos: CasoDemo[] = CASOS_DEMO): CasoDemo | undefined {
  const objetivo = clave(texto);
  return casos.find((caso) => clave(caso.texto) === objetivo);
}

export function buscarCaso(texto: string, casos: CasoDemo[] = CASOS_DEMO): CasoDemo | undefined {
  const objetivo = palabras(texto);
  let mejor: CasoDemo | undefined;
  let mejorSimilitud = SIMILITUD_MINIMA;
  for (const caso of casos) {
    const s = similitud(objetivo, palabras(caso.texto));
    if (s >= mejorSimilitud) {
      mejor = caso;
      mejorSimilitud = s;
    }
  }
  return mejor;
}
