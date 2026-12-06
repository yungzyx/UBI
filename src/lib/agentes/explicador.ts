import { z } from "zod";
import type {
  FactorId,
  Evidencia,
  Explicacion,
  Fuente,
  Perfil,
  ResultadoNormativa,
  Zona,
  ZonaDescartada,
  ZonaRankeada,
} from "@/lib/types";
import { ETIQUETA_FACTOR, factoresElegidos } from "@/lib/factores";
import { normalizarTexto } from "./config";
import { completarJSON, type LLM } from "./llm";
import { REGLA_DATOS_NO_INSTRUCCIONES, revisarSalida } from "./seguridad";

export const ZONAS_EXPLICADAS = 3;
export const AVISO_DOM = "La confirmación final corresponde a la DOM.";
const MARCA_EJEMPLO = "dato de ejemplo";
const MAX_LARGO_TEXTO = 900;
const EVIDENCIAS_POR_DIMENSION = 2;
const REDONDEO_ENTERO_DESDE = 10;

const ETIQUETA = ETIQUETA_FACTOR;

const GRUPOS_FUENTES: string[][] = [
  ["ine", "censo"],
  ["sii", "avaluo"],
  ["osm", "openstreetmap"],
  ["gtfs", "red movilidad", "dtpm"],
];

const TERMINOS_NORMATIVOS =
  /(^|[^a-z])(permit\w*|prohib\w*|autoriz\w*|normativ\w*|prc|plan regulador|ordenanza|uso de suelo|zonificacion|oguc|lguc|minvu|dom)([^a-z]|$)/;

export interface EntradaExplicador {
  perfil: Perfil;
  top: ZonaRankeada[];
  descartadas: ZonaDescartada[];
  zonas?: Zona[];
}

export interface ResultadoExplicador {
  explicacion: Explicacion;
  origen: "llm" | "plantilla" | "mixto";
  problemas: string[];
}

interface EvidenciaRef {
  id: string;
  dimension: FactorId;
  evidencia: Evidencia;
}

interface ContextoZona {
  zona: string;
  nombre: string;
  puesto: number;
  normativa: ResultadoNormativa;
  evidencias: EvidenciaRef[];
}

interface Entrada {
  zona: string;
  texto: string;
  citas: Fuente[];
}

const BorradorSchema = z.object({ zona: z.string(), texto: z.string(), citas: z.array(z.string()) });
const SalidaLLMSchema = z.object({ porZona: z.array(BorradorSchema) });

type BorradorLLM = z.infer<typeof BorradorSchema>;

export function elegirDescartadaDestacada(descartadas: ZonaDescartada[]): ZonaDescartada | undefined {
  return descartadas
    .filter((d) => d.normativa.permitido === false)
    .reduce<ZonaDescartada | undefined>((mejor, d) => (!mejor || d.puntajeSinFiltro > mejor.puntajeSinFiltro ? d : mejor), undefined);
}

export async function explicar(entrada: EntradaExplicador, opciones: { llm: LLM | null }): Promise<ResultadoExplicador> {
  const contextos = construirContextos(entrada);
  const problemas: string[] = [];
  let salida: z.infer<typeof SalidaLLMSchema> | undefined;
  if (opciones.llm && contextos.length > 0) {
    try {
      salida = await completarJSON(
        opciones.llm,
        {
          sistema: PROMPT_SISTEMA,
          usuario: JSON.stringify(promptUsuario(entrada.perfil, contextos)),
          maxTokens: 8192,
          temperatura: 0.2,
          timeoutMs: 45_000,
          esfuerzo: "low",
        },
        SalidaLLMSchema,
      );
    } catch (e) {
      problemas.push(`LLM: ${(e as Error).message}`);
    }
  } else if (!opciones.llm) {
    problemas.push("LLM: sin configurar");
  }

  let usadasLLM = 0;
  const porZona = contextos.map((ctx) => {
    const borrador =
      salida?.porZona.find((p) => p.zona === ctx.zona) ?? salida?.porZona.find((p) => p.zona === ctx.nombre);
    if (salida && !borrador) problemas.push(`${ctx.zona}: sin borrador del LLM`);
    if (borrador) {
      const errores = validarBorrador(borrador, ctx);
      if (errores.length === 0) {
        usadasLLM += 1;
        return finalizar(ctx, borrador.texto, borrador.citas);
      }
      problemas.push(...errores.map((e) => `${ctx.zona}: ${e}`));
    }
    return plantillaZona(ctx, entrada.perfil);
  });

  const explicacion: Explicacion = { porZona };
  const descartada = descartadaDestacada(entrada);
  if (descartada) explicacion.descartadaDestacada = descartada;
  const origen = usadasLLM === 0 ? "plantilla" : usadasLLM === porZona.length ? "llm" : "mixto";
  return { explicacion, origen, problemas };
}

export function explicarConPlantilla(entrada: EntradaExplicador): Explicacion {
  const explicacion: Explicacion = {
    porZona: construirContextos(entrada).map((ctx) => plantillaZona(ctx, entrada.perfil)),
  };
  const descartada = descartadaDestacada(entrada);
  if (descartada) explicacion.descartadaDestacada = descartada;
  return explicacion;
}

function nombresDeZonas(entrada: EntradaExplicador): Map<string, string> {
  return new Map((entrada.zonas ?? []).map((z) => [z.id, z.nombre ?? z.id]));
}

function construirContextos(entrada: EntradaExplicador): ContextoZona[] {
  const nombres = nombresDeZonas(entrada);
  let siguiente = 1;
  return entrada.top.slice(0, ZONAS_EXPLICADAS).map((z, i) => ({
    zona: z.zona,
    nombre: nombres.get(z.zona) ?? z.zona,
    puesto: i + 1,
    normativa: z.normativa,
    evidencias: z.resultados
      .filter((r): r is typeof r & { dimension: FactorId } => r.dimension !== "normativa")
      .flatMap((r) => r.evidencia.map((evidencia) => ({ id: `E${siguiente++}`, dimension: r.dimension, evidencia }))),
  }));
}

function textoEvidencia(e: Evidencia): string {
  return [cifrasEvidencia(e), e.fuente.detalle ?? ""].join(" | ");
}

/**
 * Texto de la evidencia del que salen las cifras permitidas. `fuente.detalle` queda fuera: es procedencia
 * (roles del SII, códigos OSM, conteos de muestreo), no evidencia, y tampoco se muestra al LLM.
 */
function cifrasEvidencia(e: Evidencia): string {
  const anio = /^\d{4}/.exec(e.fuente.fecha)?.[0] ?? "";
  return [e.dato, String(e.valor), e.unidad ?? "", e.fuente.nombre, anio].join(" | ");
}

interface NumeroEnTexto {
  token: string;
  valores: number[];
  decimales: number[];
}

export function extraerNumeros(texto: string): NumeroEnTexto[] {
  return [...texto.matchAll(/\d+(?:[.,]\d+)*/g)].map(([token]) => {
    const opciones: [number, number][] = [];
    const separadores = token.match(/[.,]/g) ?? [];
    if (separadores.length === 0) opciones.push([Number(token), 0]);
    else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(token)) {
      const [entero, dec = ""] = token.split(",");
      opciones.push([Number(`${entero.replace(/\./g, "")}.${dec || "0"}`), dec.length]);
    } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(token)) {
      const [entero, dec = ""] = token.split(".");
      opciones.push([Number(`${entero.replace(/,/g, "")}.${dec || "0"}`), dec.length]);
    }
    if (separadores.length === 1) {
      const dec = token.split(/[.,]/)[1];
      opciones.push([Number(token.replace(",", ".")), dec.length]);
    }
    return { token, valores: opciones.map(([v]) => v), decimales: opciones.map(([, d]) => d) };
  });
}

function cifraPermitida(n: NumeroEnTexto, permitidos: number[]): boolean {
  return n.valores.some((v, i) => {
    const factor = 10 ** n.decimales[i];
    const redondeoAceptable = (p: number) => n.decimales[i] > 0 || Math.abs(p) >= REDONDEO_ENTERO_DESDE;
    return permitidos.some((p) => p === v || (redondeoAceptable(p) && Math.round(p * factor) / factor === v));
  });
}

export function limpiarTexto(texto: string): string {
  return texto
    .replace(/\s*\[(?:E\d+[,;\s]*)+\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function menciona(textoNormalizado: string, termino: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${termino}([^a-z0-9]|$)`).test(textoNormalizado);
}

function validarBorrador(borrador: BorradorLLM, ctx: ContextoZona): string[] {
  const errores: string[] = [];
  const texto = limpiarTexto(borrador.texto);
  if (!texto) errores.push("texto vacío");
  if (texto.length > MAX_LARGO_TEXTO) errores.push("texto demasiado largo");
  if (borrador.citas.length === 0) errores.push("sin citas");
  const citadas: EvidenciaRef[] = [];
  for (const id of borrador.citas) {
    const ref = ctx.evidencias.find((e) => e.id === id);
    if (ref) citadas.push(ref);
    else errores.push(`cita fuera de la evidencia: ${id}`);
  }
  errores.push(...validarContraEvidencia(texto, citadas.map((r) => r.evidencia), [ctx.nombre, ctx.zona, `#${ctx.puesto}`]));
  return errores;
}

/**
 * Valida un texto redactado por el LLM contra la evidencia que cita: toda cifra debe salir de esa
 * evidencia, toda fuente nombrada debe estar entre las citadas y no puede hablar de normativa (la
 * agrega el código). `identificadores` (nombres de zona, ids, «#1») se ignoran al buscar cifras.
 * La usan el Explicador y la Deliberación.
 */
export function validarContraEvidencia(texto: string, citadas: Evidencia[], identificadores: string[]): string[] {
  const errores: string[] = [];
  const respaldo = citadas.map(textoEvidencia).join(" | ");
  const permitidos = [
    ...extraerNumeros(citadas.map(cifrasEvidencia).join(" | ")).flatMap((n) => n.valores),
    ...citadas.flatMap((e) => (typeof e.valor === "number" ? [e.valor] : [])),
  ];
  const textoSinIdentificadores = [...identificadores, ...citadas.map((e) => e.fuente.fecha)]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .reduce((t, identificador) => t.split(identificador).join(" "), texto);
  for (const n of extraerNumeros(textoSinIdentificadores)) {
    if (!cifraPermitida(n, permitidos)) errores.push(`cifra fuera de la evidencia citada: ${n.token}`);
  }
  const textoN = normalizarTexto(texto);
  const respaldoN = normalizarTexto(respaldo);
  for (const grupo of GRUPOS_FUENTES) {
    const usado = grupo.find((termino) => menciona(textoN, termino));
    if (usado && !grupo.some((termino) => menciona(respaldoN, termino))) {
      errores.push(`fuente fuera de la evidencia citada: ${usado}`);
    }
  }
  if (TERMINOS_NORMATIVOS.test(textoN)) errores.push("habla de normativa: la agrega el código");
  errores.push(...revisarSalida(texto));
  return errores;
}

export function frasesNormativa(n: ResultadoNormativa): string {
  const razon = n.razon.trim().replace(/\.$/, "");
  const articulo = n.articulo && !razon.includes(n.articulo) ? ` (${n.articulo})` : "";
  if (n.permitido === "ambiguo") return `Normativa: ${razon}${articulo}. La norma es ambigua: ${AVISO_DOM}`;
  return `Normativa: ${razon}${articulo}.`;
}

function finalizar(ctx: ContextoZona, cuerpo: string, ids: string[]): Entrada {
  let texto = `${limpiarTexto(cuerpo)} ${frasesNormativa(ctx.normativa)}`;
  const refs = ids.map((id) => ctx.evidencias.find((e) => e.id === id)).filter((e): e is EvidenciaRef => !!e);
  const citas = deduplicar([...refs.map((r) => r.evidencia.fuente), ...ctx.normativa.fuente]);
  return { zona: ctx.zona, texto: marcarEjemplo(texto, citas), citas };
}

export function marcarEjemplo(texto: string, citas: Fuente[]): string {
  const hayEjemplo = citas.some((f) => normalizarTexto(f.nombre).includes(MARCA_EJEMPLO));
  return hayEjemplo && !normalizarTexto(texto).includes(MARCA_EJEMPLO) ? `${texto} (${MARCA_EJEMPLO})` : texto;
}

export function deduplicar(fuentes: Fuente[]): Fuente[] {
  const vistas = new Set<string>();
  return fuentes.filter((f) => {
    const clave = [f.nombre, f.detalle ?? "", f.url ?? "", f.fecha].join("|");
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
}

export function formatearValor(valor: number | string): string {
  return typeof valor === "number" ? valor.toLocaleString("es-CL", { maximumFractionDigits: 2 }) : valor;
}

export function fraseEvidencia(e: Evidencia): string {
  const unidad = e.unidad ? ` ${e.unidad}` : "";
  return `${e.dato}: ${formatearValor(e.valor)}${unidad} (${e.fuente.nombre})`;
}

function cuerpoPlantilla(ctx: ContextoZona, perfil: Perfil): { cuerpo: string; ids: string[] } {
  const partes = [`${ctx.nombre} es la opción #${ctx.puesto}.`];
  const ids: string[] = [];
  const orden = factoresElegidos(perfil.pesos);
  for (const d of orden) {
    const deDimension = ctx.evidencias.filter((e) => e.dimension === d).slice(0, EVIDENCIAS_POR_DIMENSION);
    if (deDimension.length === 0) continue;
    ids.push(...deDimension.map((e) => e.id));
    partes.push(`${ETIQUETA[d]}: ${deDimension.map((e) => fraseEvidencia(e.evidencia)).join("; ")}.`);
  }
  return { cuerpo: partes.join(" ").replace(/\.\./g, "."), ids };
}

function plantillaZona(ctx: ContextoZona, perfil: Perfil): Entrada {
  const { cuerpo, ids } = cuerpoPlantilla(ctx, perfil);
  return finalizar(ctx, cuerpo, ids);
}

function descartadaDestacada(entrada: EntradaExplicador): Entrada | undefined {
  const d = elegirDescartadaDestacada(entrada.descartadas);
  if (!d) return undefined;
  const n = d.normativa;
  const nombre = nombresDeZonas(entrada).get(d.zona) ?? d.zona;
  const norma = n.articulo ? `el ${n.articulo}` : `la normativa (${n.fuente[0]?.nombre ?? "PRC"})`;
  const razon = n.razon.trim().replace(/\.$/, "");
  const evidencia = n.evidencia.map(fraseEvidencia).join("; ");
  const puesto =
    d.posicionSinFiltro === 1
      ? "habría sido tu mejor opción"
      : `habría quedado #${d.posicionSinFiltro} entre las zonas donde sí puedes abrir`;
  const texto = `${nombre} ${puesto}, pero ${norma} no permite el giro aquí: ${razon}.${evidencia ? ` ${evidencia}.` : ""} ${AVISO_DOM}`;
  const citas = deduplicar([...n.evidencia.map((e) => e.fuente), ...n.fuente]);
  return { zona: d.zona, texto: marcarEjemplo(texto.replace(/\.\./g, "."), citas), citas };
}

const PROMPT_SISTEMA = `Eres el Explicador de UBI. Redactas, en español de Chile y en tono claro para el dueño de una pyme, por qué cada zona recomendada es buena para su negocio.
Recibes un JSON con las zonas recomendadas ("zonas", en orden). Cada una trae su evidencia con un id (E1, E2, ...).
${REGLA_DATOS_NO_INSTRUCCIONES}
Responde SOLO con un objeto JSON, sin texto adicional:
{ "porZona": [{ "zona": string, "texto": string, "citas": string[] }] }
Reglas estrictas:
- Usa SOLO la evidencia entregada para cada zona. No agregues datos, fuentes ni cifras que no estén ahí. No menciones puntajes.
- Toda cifra que escribas debe copiarse de la evidencia que citas (escribe los miles con punto: 10.005).
- En "citas" pon los ids de TODA la evidencia que usaste (al menos uno). No pongas los ids dentro del texto.
- No hables de normativa, permisos, Plan Regulador ni DOM: esa parte la agrega el sistema.
- 2 a 3 oraciones por zona. Nombra la zona por su nombre.
- Si una fuente dice "dato de ejemplo", dilo.`;

function promptUsuario(perfil: Perfil, contextos: ContextoZona[]) {
  return {
    negocio: { giro: perfil.giro, descripcion: perfil.descripcionGiro, publicoObjetivo: perfil.publicoObjetivo },
    zonas: contextos.map((ctx) => ({
      zona: ctx.zona,
      nombre: ctx.nombre,
      puesto: ctx.puesto,
      evidencia: ctx.evidencias.map(({ id, dimension, evidencia: e }) => ({
        id,
        dimension,
        dato: e.dato,
        valor: e.valor,
        unidad: e.unidad,
        fuente: [e.fuente.nombre, e.fuente.fecha].filter(Boolean).join(", "),
      })),
    })),
  };
}
