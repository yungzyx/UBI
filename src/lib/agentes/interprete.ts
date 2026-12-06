import { z } from "zod";
import { REGLA_DATOS_NO_INSTRUCCIONES } from "./seguridad";
import { MAPEO_PUBLICOS, RADIO_DEMANDA_M } from "@/lib/evaluadores";
import { efectoDelPerfil } from "@/lib/evaluadores/competencia-osm";
import { acotarRadio, CATALOGO_FACTORES, CONTEO_ETIQUETAS_OSM, esEtiquetaOsm, FACTORES, FACTORES_BASE, pesosIguales } from "@/lib/factores";
import type { PerfilConUbicacion } from "@/lib/motor";
import type { FactorId, FactoresPerfil, ParametrosFactores } from "@/lib/types";
import { CONFIG_DEMO, normalizarTexto, type ConfigDemo } from "./config";
import { ErrorLLM, extraerJSON, type LLM } from "./llm";
import { resolverComuna, resolverUbicacion } from "./lugares";
import { LISTA_COMUNAS, type ComunaUBI } from "@/lib/comunas";

/** Radio por defecto de atractores y competencia cuando la IA no elige uno. */
export const RADIO_POR_DEFECTO_M = 400;

const pesoSchema = z.number().min(0).max(1);
const radioSchema = z.number().min(150).max(2000);
const etiquetasSchema = z.array(z.string().regex(/^[a-z_]+=[a-z0-9_;:-]+$/)).min(1);

const pesosSchema = z.strictObject(
  Object.fromEntries(FACTORES.map((f) => [f, pesoSchema])) as Record<FactorId, typeof pesoSchema>,
);

const FactoresPerfilSchema = z.strictObject({
  parametros: z.strictObject({
    demanda: z.strictObject({ publicos: z.array(z.string().min(1)), radioM: radioSchema }).optional(),
    atractores: z.strictObject({ etiquetas: etiquetasSchema, radioM: radioSchema }).optional(),
    competencia: z
      .strictObject({ etiquetas: etiquetasSchema, radioM: radioSchema, sentido: z.enum(["evitar", "agrupar"]) })
      .optional(),
  }),
  justificacion: z.partialRecord(z.enum(FACTORES as [FactorId, ...FactorId[]]), z.string().min(1)),
  giroNormativa: z.string().min(1).optional(),
  origen: z.enum(["llm", "generico"]),
}) satisfies z.ZodType<FactoresPerfil>;

export const PerfilSchema = z.strictObject({
  giro: z.string().min(1),
  descripcionGiro: z.string().min(1),
  publicoObjetivo: z.array(z.string().min(1)),
  presupuestoArriendoMensualCLP: z.number().positive().optional(),
  superficieMinM2: z.number().positive().optional(),
  pesos: pesosSchema.refine(
    (p) => Math.abs(FACTORES.reduce((s, d) => s + p[d], 0) - 1) < 1e-6,
    "Los pesos deben sumar 1",
  ),
  factores: FactoresPerfilSchema,
  ubicacion: z
    .strictObject({
      referencia: z.string().min(1),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      radioM: z.number().positive(),
    })
    .optional(),
  comuna: z.enum(LISTA_COMUNAS as [ComunaUBI, ...ComunaUBI[]]).optional(),
  textoOriginal: z.string(),
}) satisfies z.ZodType<PerfilConUbicacion>;

/** Lo que el LLM puede proponer por factor. Se valida suelto y el código descarta lo que no calza. */
const FactorLLMSchema = z.object({
  peso: z.number().min(0),
  justificacion: z.string().trim().max(300).nullish(),
  publicos: z.array(z.string()).max(8).nullish(),
  etiquetas: z.array(z.string()).max(12).nullish(),
  radioM: z.number().nullish(),
  sentido: z.string().nullish(),
});

const SalidaLLMSchema = z.object({
  giro: z.string().trim().min(1).max(80),
  descripcionGiro: z.string().trim().min(1).max(200),
  publicoObjetivo: z.array(z.string()).max(8),
  giroNormativa: z.string().nullish(),
  factores: z.record(z.string(), FactorLLMSchema),
  referenciaUbicacion: z.string().trim().max(120).nullish(),
});

export type MotivoFallback = "sin-llm" | "error-llm" | "salida-invalida";

export interface ResultadoInterprete {
  perfil: PerfilConUbicacion;
  origen: "llm" | "fallback";
  motivoFallback?: MotivoFallback;
  detalle?: string;
}

export interface OpcionesInterprete {
  llm: LLM | null;
  config?: ConfigDemo;
  /** Mensajes anteriores del usuario en la misma búsqueda, del más antiguo al más reciente. */
  historial?: string[];
}

/**
 * Interpreta el texto del usuario. Con `historial`, combina toda la conversación (refinar la
 * búsqueda): el LLM recibe los mensajes anteriores aparte y, si algo se contradice, manda lo más
 * reciente. La comuna y las cifras se toman del mensaje más reciente que las nombre.
 */
export async function interpretar(texto: string, opciones: OpcionesInterprete): Promise<ResultadoInterprete> {
  const historial = (opciones.historial ?? []).filter((m) => m.trim());
  if (historial.length === 0) return interpretarUno(texto, opciones);
  const combinado = [...historial, texto].join(". ");
  const r = await interpretarUno(combinado, opciones, { texto_usuario: texto, mensajes_anteriores: historial });
  return { ...r, perfil: priorizarLoReciente(r.perfil, [texto, ...[...historial].reverse()]) };
}

/** Comuna, presupuesto y superficie del mensaje más reciente que los nombra. */
function priorizarLoReciente(perfil: PerfilConUbicacion, recientesPrimero: string[]): PerfilConUbicacion {
  const copia = { ...perfil };
  const comuna = recientesPrimero.map((t) => resolverComuna(t)).find((c) => c !== undefined);
  if (comuna) copia.comuna = comuna;
  const cifras = recientesPrimero.map((t) => extraerCifras(t));
  const presupuesto = cifras.find((c) => c.presupuesto !== undefined)?.presupuesto;
  const superficie = cifras.find((c) => c.superficie !== undefined)?.superficie;
  if (presupuesto !== undefined) copia.presupuestoArriendoMensualCLP = presupuesto;
  if (superficie !== undefined) copia.superficieMinM2 = superficie;
  return copia;
}

/**
 * Respuestas del LLM ya validadas, por instancia de LLM y entrada normalizada: el modelo es de
 * razonamiento y con temperatura 0 igual puede cambiar los pesos entre una llamada y otra. Con esto
 * el mismo prompt da el mismo perfil (y el mismo ranking) mientras el servidor siga arriba.
 */
const MAX_CACHE_INTERPRETE = 100;
const cacheInterprete = new WeakMap<LLM, Map<string, string>>();
const normalizarEntrada = (s: string) => s.toLowerCase().replace(/\s+/g, " ").replace(/" /g, '"').replace(/ "/g, '"');

async function interpretarUno(
  texto: string,
  opciones: OpcionesInterprete,
  entrada: Record<string, unknown> = { texto_usuario: texto },
): Promise<ResultadoInterprete> {
  const config = opciones.config ?? CONFIG_DEMO;
  if (!opciones.llm) {
    return { perfil: interpretarSinLLM(texto, config), origen: "fallback", motivoFallback: "sin-llm" };
  }
  try {
    const sistema = promptSistema(config);
    const usuario = JSON.stringify(entrada);
    const clave = normalizarEntrada(`${sistema}|${usuario}`);
    let cache = cacheInterprete.get(opciones.llm);
    if (!cache) cacheInterprete.set(opciones.llm, (cache = new Map()));
    const guardada = cache.get(clave);
    const respuesta =
      guardada ?? (await opciones.llm.completar({ sistema, usuario, maxTokens: 4096, temperatura: 0 }));
    const perfil = perfilDesdeLLM(extraerJSON(respuesta), texto, config);
    if (!guardada) {
      if (cache.size >= MAX_CACHE_INTERPRETE) cache.delete(cache.keys().next().value!);
      cache.set(clave, respuesta);
    }
    return { perfil, origen: "llm" };
  } catch (e) {
    const motivo: MotivoFallback =
      e instanceof ErrorLLM && e.tipo !== "json" ? "error-llm" : "salida-invalida";
    console.warn(`[interprete] fallback (${motivo}): ${(e as Error).message}`);
    return {
      perfil: interpretarSinLLM(texto, config),
      origen: "fallback",
      motivoFallback: motivo,
      detalle: (e as Error).message,
    };
  }
}

/** Públicos con variable del censo, que son los únicos que Demanda puede medir. */
function publicosCenso(codigos: readonly string[]): string[] {
  return [...new Set(codigos.filter((c) => Object.hasOwn(MAPEO_PUBLICOS, c)))];
}

function slugGiro(texto: string): string {
  return normalizarTexto(texto).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "negocio";
}

/**
 * Valida la propuesta del LLM y arma el perfil. La IA elige y explica; el código decide qué acepta:
 * - Solo factores del catálogo; peso 0 o ausente = no aplica. Los elegidos se normalizan a 1.
 * - Etiquetas OSM solo si existen en data/osm/negocios-meta.json; atractores o competencia sin
 *   etiquetas válidas se descartan.
 * - Radios acotados a 150-2000 m. Demanda sin público medible usa el total de residentes.
 * - `giroNormativa` solo si es una fila de la tabla de usos; si no, la normativa queda «ambiguo».
 * - Si no queda ningún factor con peso, la salida no valida y se usa el perfil genérico.
 */
export function perfilDesdeLLM(
  salida: unknown,
  texto: string,
  config: ConfigDemo = CONFIG_DEMO,
): PerfilConUbicacion {
  const s = SalidaLLMSchema.parse(salida);
  const codigosPublico = new Set([...config.publicos.map((p) => p.codigo), ...Object.keys(MAPEO_PUBLICOS)]);
  const publico = [...new Set(s.publicoObjetivo.filter((p) => codigosPublico.has(p)))];

  const pesos = Object.fromEntries(FACTORES.map((f) => [f, 0])) as Record<FactorId, number>;
  const parametros: ParametrosFactores = {};
  const justificacion: FactoresPerfil["justificacion"] = {};
  for (const factor of FACTORES) {
    const f = Object.hasOwn(s.factores, factor) ? s.factores[factor] : undefined;
    if (!f || !(f.peso > 0)) continue;
    const radioM = acotarRadio(f.radioM ?? (factor === "demanda" ? RADIO_DEMANDA_M : RADIO_POR_DEFECTO_M));
    if (factor === "demanda") {
      const publicos = publicosCenso(f.publicos ?? publico);
      parametros.demanda = { publicos: publicos.length > 0 ? publicos : ["residentes"], radioM };
    } else if (factor === "atractores" || factor === "competencia") {
      const etiquetas = [...new Set((f.etiquetas ?? []).map((e) => e.trim()).filter(esEtiquetaOsm))];
      if (etiquetas.length === 0) continue;
      if (factor === "competencia") parametros.competencia = { etiquetas, radioM, sentido: f.sentido === "agrupar" ? "agrupar" : "evitar" };
      else parametros.atractores = { etiquetas, radioM };
    }
    pesos[factor] = f.peso;
    if (f.justificacion?.trim()) justificacion[factor] = f.justificacion.trim();
  }
  if (!FACTORES.some((f) => pesos[f] > 0)) throw new Error("El análisis no eligió ningún factor válido");

  // Si la tabla de aglomeración (con fuentes) decide el sentido, el perfil muestra ese mismo sentido y su
  // razón: así la justificación que ve el usuario no contradice al departamento de Competencia.
  if (parametros.competencia) {
    const efecto = efectoDelPerfil({ giro: slugGiro(s.giro), factores: { parametros, justificacion, origen: "llm" }, textoOriginal: texto });
    const sentido = efecto.efecto === "favorece" ? "agrupar" : "evitar";
    if (efecto.origen === "tabla" && sentido !== parametros.competencia.sentido) {
      parametros.competencia = { ...parametros.competencia, sentido };
      if (efecto.razon) justificacion.competencia = efecto.razon;
    }
  }

  const giroNormativa = config.girosNormativa.find((g) => g.codigo === s.giroNormativa?.trim())?.codigo;
  const cifras = extraerCifras(texto);
  return PerfilSchema.parse(
    limpiar({
      giro: slugGiro(s.giro),
      descripcionGiro: s.descripcionGiro,
      publicoObjetivo: publico.length > 0 ? publico : detectarPublico(texto, config),
      presupuestoArriendoMensualCLP: cifras.presupuesto,
      superficieMinM2: cifras.superficie,
      pesos: normalizarPesos(pesos),
      factores: { parametros, justificacion, ...(giroNormativa ? { giroNormativa } : {}), origen: "llm" },
      ubicacion: s.referenciaUbicacion?.trim() ? resolverUbicacion(s.referenciaUbicacion) : resolverUbicacion(texto),
      comuna: resolverComuna(texto),
      textoOriginal: texto,
    }),
  );
}

/**
 * Perfil genérico, sin IA: todos los factores con pesos iguales, atractores y competencia neutros
 * (sin etiquetas), Demanda con los públicos que nombra el texto (o el total de residentes) y la
 * normativa solo si el texto nombra literalmente una fila de la tabla de usos. Nunca se reemplaza
 * el negocio por otro: la UI muestra `AVISO_SIN_IA` (src/lib/factores.ts).
 */
export function interpretarSinLLM(texto: string, config: ConfigDemo = CONFIG_DEMO): PerfilConUbicacion {
  const cifras = extraerCifras(texto);
  const publico = detectarPublico(texto, config);
  const censo = publicosCenso(publico);
  const giroNormativa = detectarGiroNormativa(texto, config);
  return PerfilSchema.parse(
    limpiar({
      giro: giroNormativa?.codigo ?? "negocio",
      descripcionGiro: giroNormativa?.nombre ?? "Negocio sin analizar",
      publicoObjetivo: publico,
      presupuestoArriendoMensualCLP: cifras.presupuesto,
      superficieMinM2: cifras.superficie,
      pesos: pesosIguales(),
      factores: {
        parametros: { demanda: { publicos: censo.length > 0 ? censo : ["residentes"], radioM: RADIO_DEMANDA_M } },
        justificacion: {},
        ...(giroNormativa ? { giroNormativa: giroNormativa.codigo } : {}),
        origen: "generico",
      },
      ubicacion: resolverUbicacion(texto),
      comuna: resolverComuna(texto),
      textoOriginal: texto,
    }),
  );
}

function limpiar(perfil: PerfilConUbicacion): PerfilConUbicacion {
  const copia = { ...perfil };
  if (copia.ubicacion === undefined) delete copia.ubicacion;
  if (copia.comuna === undefined) delete copia.comuna;
  if (copia.presupuestoArriendoMensualCLP === undefined) delete copia.presupuestoArriendoMensualCLP;
  if (copia.superficieMinM2 === undefined) delete copia.superficieMinM2;
  return copia;
}

function contiene(textoNormalizado: string, palabra: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${palabra}([^a-z0-9]|$)`).test(textoNormalizado);
}

function detectarGiroNormativa(texto: string, config: ConfigDemo) {
  const t = normalizarTexto(texto);
  let mejor: ConfigDemo["girosNormativa"][number] | undefined;
  let mejorAciertos = 0;
  for (const giro of config.girosNormativa) {
    const aciertos = giro.palabrasClave.filter((p) => contiene(t, p)).length;
    if (aciertos > mejorAciertos) {
      mejor = giro;
      mejorAciertos = aciertos;
    }
  }
  return mejor;
}

function detectarPublico(texto: string, config: ConfigDemo): string[] {
  const t = normalizarTexto(texto);
  return config.publicos.filter((p) => p.palabrasClave.some((k) => contiene(t, k))).map((p) => p.codigo);
}

/** Lleva los pesos a centésimos que suman 1; peso 0 sigue en 0. Si ninguno es positivo, pesos iguales. */
export function normalizarPesos(pesos: Record<FactorId, number>): Record<FactorId, number> {
  const limpios = FACTORES.map((d) => (Number.isFinite(pesos[d]) && pesos[d] > 0 ? pesos[d] : 0));
  const suma = limpios.reduce((s, p) => s + p, 0);
  if (suma === 0) return pesosIguales();
  const base = limpios.map((p) => p / suma);
  const centesimos = base.map((p) => Math.floor(p * 100 + 1e-9));
  const faltantes = 100 - centesimos.reduce((s, c) => s + c, 0);
  const porResto = base
    .map((_, i) => i)
    .filter((i) => base[i] > 0)
    .sort((a, b) => base[b] * 100 - centesimos[b] - (base[a] * 100 - centesimos[a]));
  for (let k = 0; k < faltantes; k++) centesimos[porResto[k % porResto.length]] += 1;
  return Object.fromEntries(FACTORES.map((d, i) => [d, centesimos[i] / 100])) as Record<FactorId, number>;
}

function aNumero(token: string): number {
  if (/^\d{1,3}(\.\d{3})+$/.test(token)) return Number(token.replace(/\./g, ""));
  return Number(token.replace(/\./g, "").replace(",", "."));
}

function aDecimal(token: string): number {
  return Number(token.replace(",", "."));
}

const NUMEROS: Record<string, number> = {
  un: 1,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
};
const PALABRAS = Object.keys(NUMEROS).join("|");

const PISTA_SUPERFICIE =
  /(?:^|[^a-z])(?:local|locales|superficie|espacio|tamano|bodega|oficina|propiedad)\s+(?:de\s+)?(?:(?:unos|al menos|minimo|como)\s+)?$/;
const NO_ES_SUPERFICIE =
  /^\s*(?:(?:de\s+)?(?:frente|fondo|largo|ancho|altura)|(?:de|del|desde)\s|(?:a|hasta)\s+(?:(?:la|el|los|las)\s|(?:[a-z0-9.,]+\s+)?(?:cuadras?|pasos?|minutos?|kms?|kilometros?)(?![a-z])))/;

export function extraerCifras(texto: string): { presupuesto?: number; superficie?: number } {
  let t = normalizarTexto(texto).replace(/m²/g, "m2");
  let superficie: number | undefined;
  const reSuperficie =
    /(\d+(?:[.,]\d+)?)\s*(m2|mt2|mts2|metros2|metros cuadrados|mts cuadrados|metros de superficie|metros utiles|metros|mts)(?![a-z0-9])/g;
  for (const m of t.matchAll(reSuperficie)) {
    const antes = t.slice(0, m.index);
    const despues = t.slice(m.index + m[0].length);
    const esUnidadAmbigua = m[2] === "metros" || m[2] === "mts";
    if (esUnidadAmbigua && !(PISTA_SUPERFICIE.test(antes) && !NO_ES_SUPERFICIE.test(despues))) continue;
    superficie = aDecimal(m[1]);
    t = antes + " " + despues;
    break;
  }

  const candidatos: [RegExp, (m: RegExpExecArray) => number][] = [
    [/(\d+(?:[.,]\d+)?)\s*(?:millones|millon)\s+y\s+medio/, (m) => (aDecimal(m[1]) + 0.5) * 1_000_000],
    [new RegExp(`(?<![a-z])(${PALABRAS})\\s+(?:millones|millon)\\s+y\\s+medio`), (m) => (NUMEROS[m[1]] + 0.5) * 1_000_000],
    [/(\d+(?:[.,]\d+)?)\s*(?:millones|millon|palos|mm)(?![a-z])/, (m) => aDecimal(m[1]) * 1_000_000],
    [new RegExp(`(?<![a-z])(${PALABRAS})\\s+(?:millones|millon|palos)(?![a-z])`), (m) => NUMEROS[m[1]] * 1_000_000],
    [/medio millon/, () => 500_000],
    [/(\d+(?:[.,]\d+)?)\s*(?:mil|lucas|k)(?![a-z])/, (m) => aDecimal(m[1]) * 1_000],
    [/\$\s*(\d{1,3}(?:[.,]\d{3})+|\d+)/, (m) => aNumero(m[1].replace(/,/g, "."))],
    [/(?<![\d.,])(\d{1,3}(?:\.\d{3})+)(?![\d.,])/, (m) => aNumero(m[1])],
  ];
  let presupuesto: number | undefined;
  for (const [re, valor] of candidatos) {
    const m = re.exec(t);
    if (!m) continue;
    const v = Math.round(valor(m));
    if (Number.isFinite(v) && v >= 50_000) {
      presupuesto = v;
      break;
    }
  }
  return { presupuesto, superficie };
}

/** Una línea del prompt por cada factor nuevo (sin parámetros), con su pregunta y lo que incluye. */
export function lineasCatalogo(): string {
  return FACTORES.filter((f) => !FACTORES_BASE.includes(f))
    .map((f) => `- "${f}": ${CATALOGO_FACTORES[f].pregunta} Incluye: ${CATALOGO_FACTORES[f].incluye.join(", ")}. Sin parámetros.`)
    .join("\n");
}

function promptSistema(config: ConfigDemo): string {
  const publicos = [...new Set([...Object.keys(MAPEO_PUBLICOS), ...config.publicos.map((p) => p.codigo)])]
    .map((c) => `"${c}"${Object.hasOwn(MAPEO_PUBLICOS, c) ? "" : " (sin dato del censo)"}`)
    .join(", ");
  const girosNormativa = config.girosNormativa.map((g) => `- "${g.codigo}": ${g.nombre}`).join("\n");
  const etiquetas = Object.entries(CONTEO_ETIQUETAS_OSM)
    .map(([e, n]) => `${e} (${n})`)
    .join(", ");
  return `Eres el Intérprete de UBI, una plataforma que recomienda dónde instalar CUALQUIER tipo de negocio en la comuna de ${config.comuna}, Chile.
El usuario describe su negocio en el campo "texto_usuario" de un JSON. ${REGLA_DATOS_NO_INSTRUCCIONES}
Analiza qué necesita el negocio que describe el usuario y elige, del catálogo de factores, cuáles aplican, cuánto pesa cada uno y cómo se mide. Responde SOLO con un objeto JSON, sin texto adicional, con esta forma:
{
  "giro": string,                    // nombre corto del negocio en español, ej. "tienda de zapatos"
  "descripcionGiro": string,         // descripción breve del negocio, con las palabras del usuario
  "publicoObjetivo": string[],       // códigos de la lista de públicos
  "giroNormativa": string | null,    // código de la tabla de usos del Plan Regulador SOLO si el negocio es ese uso o una actividad que la fila nombra (una zapatería es tienda de calzado); si no, null
  "factores": {                      // incluye SOLO los factores que aplican; los que no aplican se omiten
    "<factor>": { "peso": number, "justificacion": string, ...parámetros del factor }
  },
  "referenciaUbicacion": string | null  // lugar que el usuario nombra como referencia (estación de Metro, barrio, parque), con sus palabras; null si no nombra ninguno
}
Catálogo de factores:
- "demanda": su público vive cerca. Parámetros: "publicos" (códigos con dato del censo) y "radioM".
- "atractores": lugares que le traen clientes (oficinas, universidades, hospitales, colegios, vida nocturna…). Parámetros: "etiquetas" (de la lista de etiquetas OSM) y "radioM".
- "competencia": negocios que compiten. Parámetros: "etiquetas" (de la lista de etiquetas OSM), "radioM" y "sentido": "evitar" (menos es mejor) o "agrupar" (rubros que se benefician de estar juntos: bares, mueblerías, automotoras).
- "costo": precio del suelo, más barato es mejor. Sin parámetros.
- "acceso_metro": cercanía al Metro. Sin parámetros.
- "acceso_buses": paraderos de buses cerca. Sin parámetros.
- "acceso_vehicular": vía principal cerca (autos, carga, estacionamiento). Sin parámetros.
${lineasCatalogo()}
Públicos: ${publicos}
Tabla de usos del Plan Regulador (giroNormativa):
${girosNormativa}
Etiquetas OSM disponibles, con cuántos hay en la comuna: ${etiquetas}
Reglas:
- Si el JSON trae "mensajes_anteriores", el usuario está refinando su búsqueda: combina todo lo que dijo; si algo se contradice, manda lo más reciente ("texto_usuario").
- Los pesos van entre 0 y 1 y reflejan lo que de verdad importa para ESE negocio y las prioridades que nombra el usuario.
- Si el usuario pide alejarse de algo que mide un factor o dice que no le importa («lejos del Metro», «que no esté en una avenida», «no me importa la competencia», «ignora el costo»), ese factor NO va: UBI no premia la lejanía. Omítelo aunque normalmente aplicaría al negocio.
- "justificacion": una frase corta en español, dirigida al usuario, de por qué ese factor importa para su negocio.
- Elige solo los factores que de verdad importan para ESE negocio (normalmente entre 4 y 8). No uses un factor sin parámetros para algo que ya mide otro que elegiste.
- "radioM" entre 150 y 2000 metros: chico para compras de paso, grande para destinos (clínicas, veterinarias, mueblerías).
- Usa solo etiquetas OSM de la lista, escritas exactamente igual.
- No incluyas cifras de presupuesto ni superficie: las extrae otro componente.
- No inventes coordenadas: solo copia el nombre del lugar; otro componente lo ubica en el mapa.`;
}
