import { z } from "zod";
import type {
  Dimension,
  DimensionPonderada,
  Evidencia,
  Explicacion,
  Fuente,
  Perfil,
  ResultadoNormativa,
  Zona,
  ZonaDescartada,
  ZonaRankeada,
} from "@/lib/types";
import { normalizarTexto } from "./config";
import { extraerJSON, type LLM } from "./llm";

export const ZONAS_EXPLICADAS = 3;
export const AVISO_DOM = "La confirmación final corresponde a la DOM.";
const MARCA_EJEMPLO = "dato de ejemplo";
const MAX_LARGO_TEXTO = 900;

const ETIQUETA: Record<Dimension, string> = {
  normativa: "Normativa",
  demanda: "Demanda",
  competencia: "Competencia",
  costo: "Costo",
  accesibilidad: "Accesibilidad",
};

const GRUPOS_FUENTES: string[][] = [
  ["ine", "censo"],
  ["sii", "avaluo"],
  ["osm", "openstreetmap"],
  ["prc", "plan regulador", "ordenanza"],
  ["oguc"],
  ["lguc"],
  ["minvu"],
  ["gtfs", "red movilidad", "dtpm"],
];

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
  dimension: Dimension;
  evidencia: Evidencia;
}

interface ContextoZona {
  zona: string;
  nombre: string;
  puesto?: number;
  normativa: ResultadoNormativa;
  evidencias: EvidenciaRef[];
  corpus: string;
  permitidos: number[];
}

interface Entrada {
  zona: string;
  texto: string;
  citas: Fuente[];
}

const SalidaLLMSchema = z.object({
  porZona: z.array(z.object({ zona: z.string(), texto: z.string(), citas: z.array(z.string()) })),
  descartadaDestacada: z.object({ zona: z.string(), texto: z.string(), citas: z.array(z.string()) }).nullish(),
});

type BorradorLLM = z.infer<typeof SalidaLLMSchema>["porZona"][number];

export function elegirDescartadaDestacada(descartadas: ZonaDescartada[]): ZonaDescartada | undefined {
  return descartadas
    .filter((d) => d.normativa.permitido === false)
    .reduce<ZonaDescartada | undefined>((mejor, d) => (!mejor || d.puntajeSinFiltro > mejor.puntajeSinFiltro ? d : mejor), undefined);
}

export async function explicar(entrada: EntradaExplicador, opciones: { llm: LLM | null }): Promise<ResultadoExplicador> {
  const contextos = construirContextos(entrada);
  const problemas: string[] = [];
  let salida: z.infer<typeof SalidaLLMSchema> | undefined;
  if (opciones.llm) {
    try {
      const respuesta = await opciones.llm.completar({
        sistema: PROMPT_SISTEMA,
        usuario: JSON.stringify(promptUsuario(entrada.perfil, contextos)),
        maxTokens: 1500,
        temperatura: 0.2,
        timeoutMs: 20_000,
      });
      salida = SalidaLLMSchema.parse(extraerJSON(respuesta));
    } catch (e) {
      problemas.push(`LLM: ${(e as Error).message}`);
    }
  } else {
    problemas.push("LLM: sin configurar");
  }

  let usadasLLM = 0;
  const resolver = (ctx: ContextoZona, borrador: BorradorLLM | null | undefined, descartada: boolean): Entrada => {
    if (borrador) {
      const errores = validarBorrador(borrador, ctx, descartada);
      if (errores.length === 0) {
        usadasLLM += 1;
        return finalizar(ctx, borrador.texto, borrador.citas, descartada);
      }
      problemas.push(...errores.map((e) => `${ctx.zona}: ${e}`));
    }
    return descartada ? plantillaDescartada(ctx) : plantillaZona(ctx, entrada.perfil);
  };

  const porZona = contextos.top.map((ctx) =>
    resolver(ctx, salida?.porZona.find((p) => p.zona === ctx.zona), false),
  );
  const explicacion: Explicacion = { porZona };
  if (contextos.descartada) {
    const borrador = salida?.descartadaDestacada?.zona === contextos.descartada.zona ? salida.descartadaDestacada : null;
    explicacion.descartadaDestacada = resolver(contextos.descartada, borrador, true);
  }
  const total = porZona.length + (contextos.descartada ? 1 : 0);
  const origen = usadasLLM === 0 ? "plantilla" : usadasLLM === total ? "llm" : "mixto";
  return { explicacion, origen, problemas };
}

export function explicarConPlantilla(entrada: EntradaExplicador): Explicacion {
  const contextos = construirContextos(entrada);
  const explicacion: Explicacion = { porZona: contextos.top.map((ctx) => plantillaZona(ctx, entrada.perfil)) };
  if (contextos.descartada) explicacion.descartadaDestacada = plantillaDescartada(contextos.descartada);
  return explicacion;
}

function construirContextos(entrada: EntradaExplicador): { top: ContextoZona[]; descartada?: ContextoZona } {
  const nombres = new Map((entrada.zonas ?? []).map((z) => [z.id, z.nombre ?? z.id]));
  let siguiente = 1;
  const refs = (dimension: Dimension, evidencias: Evidencia[]): EvidenciaRef[] =>
    evidencias.map((evidencia) => ({ id: `E${siguiente++}`, dimension, evidencia }));

  const contexto = (zona: string, normativa: ResultadoNormativa, evidencias: EvidenciaRef[], puesto?: number): ContextoZona => {
    const nombre = nombres.get(zona) ?? zona;
    const corpus = [
      zona,
      nombre,
      normativa.razon,
      normativa.articulo ?? "",
      ...evidencias.flatMap(({ evidencia: e }) => [e.dato, String(e.valor), e.unidad ?? "", ...textoFuente(e.fuente)]),
      ...normativa.fuente.flatMap(textoFuente),
    ].join(" | ");
    const permitidos = [
      ...extraerNumeros(corpus).flatMap((n) => n.valores),
      ...evidencias.flatMap(({ evidencia: e }) => (typeof e.valor === "number" ? [e.valor] : [])),
      ...(puesto ? [puesto] : []),
    ];
    return { zona, nombre, puesto, normativa, evidencias, corpus, permitidos };
  };

  const top = entrada.top.slice(0, ZONAS_EXPLICADAS).map((z, i) => {
    const evidencias = [
      ...refs("normativa", z.normativa.evidencia),
      ...z.resultados.filter((r) => r.dimension !== "normativa").flatMap((r) => refs(r.dimension, r.evidencia)),
    ];
    return contexto(z.zona, z.normativa, evidencias, i + 1);
  });
  const destacada = elegirDescartadaDestacada(entrada.descartadas);
  const descartada = destacada
    ? contexto(destacada.zona, destacada.normativa, refs("normativa", destacada.normativa.evidencia))
    : undefined;
  return { top, descartada };
}

function textoFuente(f: Fuente): string[] {
  return [f.nombre, f.detalle ?? "", f.fecha];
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
    return permitidos.some((p) => p === v || Math.round(p * factor) / factor === v);
  });
}

function limpiarTexto(texto: string): string {
  return texto
    .replace(/\s*\[(?:E\d+[,;\s]*)+\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function validarBorrador(borrador: BorradorLLM, ctx: ContextoZona, descartada: boolean): string[] {
  const errores: string[] = [];
  const texto = limpiarTexto(borrador.texto);
  if (!texto) errores.push("texto vacío");
  if (texto.length > MAX_LARGO_TEXTO) errores.push("texto demasiado largo");
  if (borrador.citas.length === 0) errores.push("sin citas");
  const ids = new Set(ctx.evidencias.map((e) => e.id));
  for (const id of borrador.citas) if (!ids.has(id)) errores.push(`cita fuera de la evidencia: ${id}`);
  if (descartada && !borrador.citas.some((id) => ctx.evidencias.find((e) => e.id === id)?.dimension === "normativa")) {
    errores.push("la descartada no cita la normativa");
  }
  for (const n of extraerNumeros(texto)) {
    if (!cifraPermitida(n, ctx.permitidos)) errores.push(`cifra fuera de la evidencia: ${n.token}`);
  }
  const textoN = normalizarTexto(texto);
  const corpusN = normalizarTexto(ctx.corpus);
  const menciona = (t: string, termino: string) => new RegExp(`(^|[^a-z0-9])${termino}([^a-z0-9]|$)`).test(t);
  for (const grupo of GRUPOS_FUENTES) {
    const usado = grupo.find((termino) => menciona(textoN, termino));
    if (usado && !grupo.some((termino) => menciona(corpusN, termino))) {
      errores.push(`fuente fuera de la evidencia: ${usado}`);
    }
  }
  return errores;
}

function finalizar(ctx: ContextoZona, textoBruto: string, ids: string[], descartada: boolean): Entrada {
  let texto = limpiarTexto(textoBruto);
  const requiereDOM = descartada || ctx.normativa.permitido === "ambiguo";
  if (requiereDOM && !/\bDOM\b/.test(texto)) texto = `${texto} ${AVISO_DOM}`;
  const refs = ids.map((id) => ctx.evidencias.find((e) => e.id === id)).filter((e): e is EvidenciaRef => !!e);
  const citas = deduplicar(refs.map((r) => r.evidencia.fuente));
  if (citas.some((f) => normalizarTexto(f.nombre).includes(MARCA_EJEMPLO)) && !normalizarTexto(texto).includes(MARCA_EJEMPLO)) {
    texto = `${texto} (${MARCA_EJEMPLO})`;
  }
  return { zona: ctx.zona, texto, citas };
}

function deduplicar(fuentes: Fuente[]): Fuente[] {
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

function fraseEvidencia(e: Evidencia): string {
  const unidad = e.unidad ? ` ${e.unidad}` : "";
  return `${e.dato}: ${formatearValor(e.valor)}${unidad} (${e.fuente.nombre})`;
}

const EVIDENCIAS_POR_DIMENSION = 2;

function plantillaZona(ctx: ContextoZona, perfil: Perfil): Entrada {
  const n = ctx.normativa;
  const partes = [`${ctx.nombre} es la opción #${ctx.puesto}.`];
  const articulo = n.articulo ? ` (${n.articulo})` : "";
  const razon = n.razon.trim().replace(/\.$/, "");
  partes.push(
    n.permitido === "ambiguo"
      ? `Normativa: ${razon}${articulo}. La norma es ambigua: ${AVISO_DOM}`
      : `Normativa: ${razon}${articulo}.`,
  );
  const usadas: EvidenciaRef[] = ctx.evidencias.filter((e) => e.dimension === "normativa");
  const orden = (Object.keys(perfil.pesos) as DimensionPonderada[]).sort((a, b) => perfil.pesos[b] - perfil.pesos[a]);
  for (const d of orden) {
    const deDimension = ctx.evidencias.filter((e) => e.dimension === d).slice(0, EVIDENCIAS_POR_DIMENSION);
    if (deDimension.length === 0) continue;
    usadas.push(...deDimension);
    partes.push(`${ETIQUETA[d]}: ${deDimension.map((e) => fraseEvidencia(e.evidencia)).join("; ")}.`);
  }
  return finalizar(ctx, partes.join(" ").replace(/\.\./g, "."), usadas.map((e) => e.id), false);
}

function plantillaDescartada(ctx: ContextoZona): Entrada {
  const n = ctx.normativa;
  const norma = n.articulo ? `el ${n.articulo}` : `la normativa (${n.fuente[0]?.nombre ?? "PRC"})`;
  const evidencia = ctx.evidencias.map((e) => fraseEvidencia(e.evidencia)).join("; ");
  const texto = `${ctx.nombre} parecía una buena opción, pero ${norma} no permite el giro aquí: ${n.razon}${evidencia ? ` ${evidencia}.` : ""} ${AVISO_DOM}`;
  return finalizar(ctx, texto.replace(/\.\./g, "."), ctx.evidencias.map((e) => e.id), true);
}

const PROMPT_SISTEMA = `Eres el Explicador de UBI. Redactas, en español de Chile y en tono claro para el dueño de una pyme, por qué cada zona quedó donde quedó.
Recibes un JSON con las zonas recomendadas ("zonas", en orden) y una zona descartada por el Plan Regulador ("descartada"). Cada una trae su evidencia con un id (E1, E2, ...).
Responde SOLO con un objeto JSON, sin texto adicional:
{ "porZona": [{ "zona": string, "texto": string, "citas": string[] }], "descartadaDestacada": { "zona": string, "texto": string, "citas": string[] } | null }
Reglas estrictas:
- Usa SOLO la evidencia entregada para cada zona. No agregues datos, normas, fuentes ni cifras que no estén ahí. No menciones puntajes.
- Toda cifra que escribas debe copiarse tal cual de la evidencia de esa misma zona.
- En "citas" pon los ids de la evidencia que usaste (al menos uno). No pongas los ids dentro del texto.
- 2 a 4 oraciones por zona. Nombra la zona por su nombre.
- Si la normativa de una zona es "ambiguo", dilo y deriva a la DOM.
- Para la descartada: explica que parecía buena, pero el PRC (cita el artículo de la evidencia) no permite el giro, y que la confirmación final corresponde a la DOM.
- Si una fuente dice "dato de ejemplo", dilo.`;

function promptUsuario(perfil: Perfil, contextos: { top: ContextoZona[]; descartada?: ContextoZona }) {
  const zona = (ctx: ContextoZona) => ({
    zona: ctx.zona,
    nombre: ctx.nombre,
    ...(ctx.puesto ? { puesto: ctx.puesto } : {}),
    normativa: { permitido: ctx.normativa.permitido, razon: ctx.normativa.razon, articulo: ctx.normativa.articulo },
    evidencia: ctx.evidencias.map(({ id, dimension, evidencia: e }) => ({
      id,
      dimension,
      dato: e.dato,
      valor: e.valor,
      unidad: e.unidad,
      fuente: [e.fuente.nombre, e.fuente.detalle, e.fuente.fecha].filter(Boolean).join(", "),
    })),
  });
  return {
    negocio: { giro: perfil.giro, descripcion: perfil.descripcionGiro, publicoObjetivo: perfil.publicoObjetivo },
    zonas: contextos.top.map(zona),
    descartada: contextos.descartada ? zona(contextos.descartada) : null,
  };
}
