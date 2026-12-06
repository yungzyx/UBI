import { z } from "zod";
import type { PerfilConUbicacion } from "@/lib/motor";
import type { DimensionPonderada } from "@/lib/types";
import { CONFIG_DEMO, normalizarTexto, type ConfigDemo, type GiroDemo } from "./config";
import { ErrorLLM, extraerJSON, type LLM } from "./llm";
import { resolverUbicacion } from "./lugares";

const DIMENSIONES: readonly DimensionPonderada[] = ["demanda", "competencia", "costo", "accesibilidad"];

const pesosSchema = z.strictObject({
  demanda: z.number().min(0).max(1),
  competencia: z.number().min(0).max(1),
  costo: z.number().min(0).max(1),
  accesibilidad: z.number().min(0).max(1),
});

export const PerfilSchema = z.strictObject({
  giro: z.string().min(1),
  descripcionGiro: z.string().min(1),
  publicoObjetivo: z.array(z.string().min(1)),
  presupuestoArriendoMensualCLP: z.number().positive().optional(),
  superficieMinM2: z.number().positive().optional(),
  pesos: pesosSchema.refine(
    (p) => Math.abs(DIMENSIONES.reduce((s, d) => s + p[d], 0) - 1) < 1e-6,
    "Los pesos deben sumar 1",
  ),
  ubicacion: z
    .strictObject({
      referencia: z.string().min(1),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      radioM: z.number().positive(),
    })
    .optional(),
  textoOriginal: z.string(),
}) satisfies z.ZodType<PerfilConUbicacion>;

const SalidaLLMSchema = z.object({
  giro: z.string(),
  descripcionGiro: z.string().trim().min(1).max(200),
  publicoObjetivo: z.array(z.string()).max(8),
  pesos: z.object({
    demanda: z.number().min(0),
    competencia: z.number().min(0),
    costo: z.number().min(0),
    accesibilidad: z.number().min(0),
  }),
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
}

export async function interpretar(texto: string, opciones: OpcionesInterprete): Promise<ResultadoInterprete> {
  const config = opciones.config ?? CONFIG_DEMO;
  if (!opciones.llm) {
    return { perfil: interpretarSinLLM(texto, config), origen: "fallback", motivoFallback: "sin-llm" };
  }
  try {
    const respuesta = await opciones.llm.completar({
      sistema: promptSistema(config),
      usuario: texto,
      maxTokens: 4096,
      temperatura: 0,
    });
    return { perfil: perfilDesdeLLM(extraerJSON(respuesta), texto, config), origen: "llm" };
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

export function perfilDesdeLLM(
  salida: unknown,
  texto: string,
  config: ConfigDemo = CONFIG_DEMO,
): PerfilConUbicacion {
  const s = SalidaLLMSchema.parse(salida);
  const giro = config.giros[s.giro];
  if (!giro) throw new Error(`Giro fuera del catálogo: ${s.giro}`);
  const codigosPublico = new Set(config.publicos.map((p) => p.codigo));
  const publico = [...new Set(s.publicoObjetivo.filter((p) => codigosPublico.has(p)))];
  const cifras = extraerCifras(texto);
  return PerfilSchema.parse(
    limpiar({
      giro: giro.codigo,
      descripcionGiro: s.descripcionGiro,
      publicoObjetivo: publico.length > 0 ? publico : detectarPublico(texto, config, giro),
      presupuestoArriendoMensualCLP: cifras.presupuesto,
      superficieMinM2: cifras.superficie,
      pesos: normalizarPesos(s.pesos),
      ubicacion: s.referenciaUbicacion?.trim() ? resolverUbicacion(s.referenciaUbicacion) : resolverUbicacion(texto),
      textoOriginal: texto,
    }),
  );
}

export function interpretarSinLLM(texto: string, config: ConfigDemo = CONFIG_DEMO): PerfilConUbicacion {
  const giro = detectarGiro(texto, config);
  const cifras = extraerCifras(texto);
  return PerfilSchema.parse(
    limpiar({
      giro: giro.codigo,
      descripcionGiro: giro.descripcion,
      publicoObjetivo: detectarPublico(texto, config, giro),
      presupuestoArriendoMensualCLP: cifras.presupuesto,
      superficieMinM2: cifras.superficie,
      pesos: pesosPorPrioridades(texto, giro),
      ubicacion: resolverUbicacion(texto),
      textoOriginal: texto,
    }),
  );
}

function limpiar(perfil: PerfilConUbicacion): PerfilConUbicacion {
  const copia = { ...perfil };
  if (copia.ubicacion === undefined) delete copia.ubicacion;
  if (copia.presupuestoArriendoMensualCLP === undefined) delete copia.presupuestoArriendoMensualCLP;
  if (copia.superficieMinM2 === undefined) delete copia.superficieMinM2;
  return copia;
}

function contiene(textoNormalizado: string, palabra: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${palabra}([^a-z0-9]|$)`).test(textoNormalizado);
}

function detectarGiro(texto: string, config: ConfigDemo): GiroDemo {
  const t = normalizarTexto(texto);
  let mejor: GiroDemo | undefined;
  let mejorAciertos = 0;
  for (const giro of Object.values(config.giros)) {
    const aciertos = giro.palabrasClave.filter((p) => contiene(t, p)).length;
    if (aciertos > mejorAciertos) {
      mejor = giro;
      mejorAciertos = aciertos;
    }
  }
  const porDefecto = config.giros[config.giroPorDefecto];
  if (!porDefecto) throw new Error(`Giro por defecto fuera del catálogo: ${config.giroPorDefecto}`);
  return mejor ?? porDefecto;
}

function detectarPublico(texto: string, config: ConfigDemo, giro: GiroDemo): string[] {
  const t = normalizarTexto(texto);
  const detectados = config.publicos.filter((p) => p.palabrasClave.some((k) => contiene(t, k))).map((p) => p.codigo);
  return detectados.length > 0 ? detectados : [...giro.publicoPorDefecto];
}

const PRIORIDADES: Record<DimensionPonderada, string[]> = {
  demanda: ["flujo", "mucha gente", "harta gente", "clientes", "demanda", "publico"],
  competencia: ["competencia", "competidores", "diferenciar"],
  costo: ["barato", "barata", "economico", "economica", "bajo costo", "ajustado", "arriendo bajo", "poco presupuesto", "presupuesto limitado", "ahorrar"],
  accesibilidad: ["metro", "transporte", "micro", "paradero", "acceso", "accesible", "estacionamiento", "locomocion", "conectividad"],
};

const REFUERZO_PRIORIDAD = 0.15;

function pesosPorPrioridades(texto: string, giro: GiroDemo): Record<DimensionPonderada, number> {
  const t = normalizarTexto(texto);
  const pesos = { ...giro.pesosPorDefecto };
  for (const d of DIMENSIONES) {
    if (PRIORIDADES[d].some((k) => contiene(t, k))) pesos[d] += REFUERZO_PRIORIDAD;
  }
  return normalizarPesos(pesos);
}

export function normalizarPesos(pesos: Record<DimensionPonderada, number>): Record<DimensionPonderada, number> {
  const limpios = DIMENSIONES.map((d) => (Number.isFinite(pesos[d]) && pesos[d] > 0 ? pesos[d] : 0));
  const suma = limpios.reduce((s, p) => s + p, 0);
  const base = suma > 0 ? limpios.map((p) => p / suma) : limpios.map(() => 1 / DIMENSIONES.length);
  const centesimos = base.map((p) => Math.floor(p * 100 + 1e-9));
  const faltantes = 100 - centesimos.reduce((s, c) => s + c, 0);
  const porResto = base.map((p, i) => i).sort((a, b) => base[b] * 100 - centesimos[b] - (base[a] * 100 - centesimos[a]));
  for (let k = 0; k < faltantes; k++) centesimos[porResto[k]] += 1;
  return Object.fromEntries(DIMENSIONES.map((d, i) => [d, centesimos[i] / 100])) as Record<DimensionPonderada, number>;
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

function promptSistema(config: ConfigDemo): string {
  const giros = Object.values(config.giros)
    .map((g) => `- "${g.codigo}": ${g.nombre}`)
    .join("\n");
  const publicos = config.publicos.map((p) => `"${p.codigo}"`).join(", ");
  return `Eres el Intérprete de UBI, una plataforma que recomienda dónde instalar un negocio en la comuna de ${config.comuna}, Chile.
Convierte lo que cuenta el usuario en un perfil estructurado. Responde SOLO con un objeto JSON, sin texto adicional, con esta forma:
{
  "giro": string,                         // uno de los códigos de la lista de giros
  "descripcionGiro": string,              // descripción breve del negocio, en español, con las palabras del usuario
  "publicoObjetivo": string[],            // códigos de la lista de públicos
  "pesos": { "demanda": number, "competencia": number, "costo": number, "accesibilidad": number }, // entre 0 y 1, suman 1
  "referenciaUbicacion": string | null    // lugar que el usuario nombra como referencia (estación de Metro, barrio, parque), con sus palabras; null si no nombra ninguno
}
Giros disponibles (si el negocio no calza exactamente, usa el más cercano):
${giros}
Públicos disponibles: ${publicos}
Reglas:
- Los pesos reflejan las prioridades del usuario: demanda = que viva o circule su público; competencia = pocos negocios similares cerca; costo = arriendo bajo; accesibilidad = transporte público y vías.
- Si el usuario no menciona prioridades, usa pesos equilibrados con algo más de peso en demanda.
- No incluyas cifras: el presupuesto y la superficie los extrae otro componente.
- No inventes coordenadas: solo copia el nombre del lugar; otro componente lo ubica en el mapa.`;
}
