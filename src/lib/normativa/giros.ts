import catalogoJson from "../../../data/giros/catalogo.json";
import siiJson from "../../../data/giros/sii-actividades.json";
import type { Fuente } from "@/lib/types";

/** Clases de equipamiento del artículo 2.1.33 de la OGUC. */
export const CLASES_EQUIPAMIENTO = [
  "cientifico",
  "comercio",
  "culto_cultura",
  "deporte",
  "educacion",
  "esparcimiento",
  "salud",
  "seguridad",
  "servicios",
  "social",
] as const;
export type ClaseEquipamiento = (typeof CLASES_EQUIPAMIENTO)[number];

/**
 * - explicita: la OGUC nombra la actividad (o una equivalente directa) dentro de la clase.
 * - interpretacion: asimilación nuestra; hay que confirmarla con la ordenanza local o una circular DDU.
 */
export type Asimilacion = "explicita" | "interpretacion";

export interface Giro {
  id: string;
  nombre: string;
  sinonimos: string[];
  clase: ClaseEquipamiento;
  asimilacion: Asimilacion;
  textoOguc: string; // lo que dice la OGUC (o por qué es interpretación)
  sii: string[]; // códigos de actividad económica del SII
  osm: string[]; // etiquetas "clave=valor" de OpenStreetMap
}

export interface ActividadSii {
  codigo: string;
  glosa: string;
  rubro: string;
  grupo: string;
  afectoIva: string;
  categoriaTributaria: string;
}

export const catalogo = catalogoJson as {
  fuentes: { oguc: Fuente; sii: Fuente; osm: Fuente };
  clases: Record<ClaseEquipamiento, string>;
  notaClases: string;
  giros: Giro[];
};

export const actividadesSii = siiJson as { fuente: Fuente; total: number; actividades: ActividadSii[] };

const porCodigo = new Map(actividadesSii.actividades.map((a) => [a.codigo, a]));
const porId = new Map(catalogo.giros.map((g) => [g.id, g]));

export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function giroPorId(id: string): Giro | undefined {
  return porId.get(id);
}

export function actividadSii(codigo: string): ActividadSii | undefined {
  return porCodigo.get(codigo);
}

/**
 * Busca el giro del catálogo que mejor calza con un texto libre («quiero abrir una cafetería»).
 * Gana el nombre o sinónimo más largo que aparezca completo en el texto; sin calce devuelve undefined.
 */
export function buscarGiro(texto: string): Giro | undefined {
  const t = ` ${normalizar(texto)} `;
  let mejor: { giro: Giro; largo: number } | undefined;
  for (const giro of catalogo.giros) {
    for (const termino of [giro.nombre, giro.id.replace(/_/g, " "), ...giro.sinonimos]) {
      const n = normalizar(termino);
      if (n && t.includes(` ${n} `) && (!mejor || n.length > mejor.largo)) mejor = { giro, largo: n.length };
    }
  }
  return mejor?.giro;
}

/**
 * Respaldo para giros fuera del catálogo: clase OGUC según el prefijo del código SII (CIIU4.CL).
 * Todas son «interpretacion». Gana el prefijo más largo. Códigos sin regla (agricultura, industria,
 * construcción, transporte, etc.) no son equipamiento: devuelven undefined.
 */
export const REGLAS_PREFIJO_SII: ReadonlyArray<readonly [string, ClaseEquipamiento]> = [
  ["45", "comercio"], // venta y servicio automotor
  ["47", "comercio"], // comercio al por menor
  ["56", "comercio"], // restaurantes y servicio de bebidas
  ["64", "servicios"], ["65", "servicios"], ["66", "servicios"], // financieras y seguros
  ["68", "servicios"], ["69", "servicios"], ["70", "servicios"], ["71", "servicios"],
  ["73", "servicios"], ["74", "servicios"], ["75", "servicios"], // profesionales y veterinarias
  ["72", "cientifico"], // investigación y desarrollo
  ["85", "educacion"],
  ["854100", "deporte"], // enseñanza deportiva
  ["86", "salud"],
  ["862021", "servicios"], ["862022", "servicios"], ["862031", "servicios"], ["862032", "servicios"], // centros médicos o dentales
  ["869092", "servicios"],
  ["87", "salud"], ["88", "social"],
  ["591400", "culto_cultura"], // exhibición de películas: cines
  ["90", "culto_cultura"], ["91", "culto_cultura"], ["910300", "esparcimiento"],
  ["92", "esparcimiento"], ["93", "deporte"], ["932", "esparcimiento"], ["931102", "esparcimiento"],
  ["949100", "culto_cultura"], ["9499", "social"], ["949903", "culto_cultura"], ["941", "servicios"], ["942", "social"], ["949200", "social"],
  ["95", "servicios"], // reparaciones: servicios artesanales
  ["96", "servicios"], ["960320", "salud"], ["960902", "deporte"], // cementerios (salud), saunas (deporte)
];

export function clasePorCodigoSii(codigo: string): ClaseEquipamiento | undefined {
  let mejor: readonly [string, ClaseEquipamiento] | undefined;
  for (const regla of REGLAS_PREFIJO_SII) {
    if (codigo.startsWith(regla[0]) && (!mejor || regla[0].length > mejor[0].length)) mejor = regla;
  }
  return mejor?.[1];
}
