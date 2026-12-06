import { DESCRIPCION_FACTOR, ETIQUETA_FACTOR, FACTORES } from "@/lib/factores";
import type { Dimension, Fuente, ResultadoNormativa } from "@/lib/types";

export { factoresElegidos } from "@/lib/factores";

export const DIMENSIONES_PONDERADAS = FACTORES;

export const ETIQUETA_DIMENSION: Record<Dimension, string> = {
  normativa: "Normativa (Plan Regulador)",
  ...ETIQUETA_FACTOR,
};

export const DESCRIPCION_DIMENSION: Record<Dimension, string> = {
  normativa: "¿El Plan Regulador permite tu giro aquí?",
  ...DESCRIPCION_FACTOR,
};

const PUBLICOS_CONOCIDOS: Record<string, string> = {
  familias_jovenes: "Familias jóvenes",
  trabajadores_oficina: "Trabajadores de oficina",
  estudiantes: "Estudiantes",
  adultos_mayores: "Adultos mayores",
  turistas: "Turistas",
  vecinos: "Vecinos del barrio",
  ninos: "Niños",
  jovenes: "Jóvenes",
};

const numero = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });
const pesos = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const porcentaje = new Intl.NumberFormat("es-CL", { style: "percent", maximumFractionDigits: 0 });
const fecha = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function formatearNumero(valor: number): string {
  return numero.format(valor);
}

export function formatearCLP(valor: number): string {
  return pesos.format(valor);
}

export function formatearPorcentaje(valor: number): string {
  return porcentaje.format(valor);
}

export function formatearValor(valor: number | string, unidad?: string): string {
  const texto = typeof valor === "number" ? formatearNumero(valor) : valor;
  return unidad ? `${texto} ${unidad}` : texto;
}

export function formatearFecha(iso: string): string {
  const instante = Date.parse(iso);
  return Number.isNaN(instante) ? iso : fecha.format(instante);
}

export function etiquetaPublico(codigo: string): string {
  const conocido = PUBLICOS_CONOCIDOS[codigo];
  if (conocido) return conocido;
  const texto = codigo.replace(/[_-]+/g, " ").trim();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function claveFuente(fuente: Fuente): string {
  return [fuente.nombre, fuente.detalle ?? "", fuente.url ?? "", fuente.fecha].join("|");
}

export function fuentesUnicas(fuentes: Fuente[]): Fuente[] {
  const vistas = new Set<string>();
  return fuentes.filter((fuente) => {
    const clave = claveFuente(fuente);
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
}

export type TonoNormativa = "permitido" | "ambiguo" | "prohibido";

export function estadoNormativa(normativa: ResultadoNormativa): { tono: TonoNormativa; titulo: string } {
  if (normativa.permitido === "ambiguo") {
    return { tono: "ambiguo", titulo: "Normativa ambigua: consultar con la DOM" };
  }
  if (normativa.permitido) {
    return { tono: "permitido", titulo: "Permitido por el Plan Regulador" };
  }
  return { tono: "prohibido", titulo: "No permitido por el Plan Regulador" };
}

/**
 * La cita textual de la ordenanza que trae la razón normativa («restaurantes diurnos y nocturnos…»),
 * para no repetir la zona y el artículo que ya se muestran aparte. Sin comillas, la razón completa.
 */
export function citaNormativa(razon: string): string {
  return razon.match(/«([^»]+)»/)?.[1] ?? razon;
}
