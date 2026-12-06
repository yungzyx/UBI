import { z } from "zod";
import { nombreGiro, tablaUsos } from "@/lib/normativa";
import {
  ADVERTENCIA_TRAMITES,
  CONDICIONES,
  ETIQUETA_CONDICION,
  seleccionarPasos,
  type Condiciones,
  type TablaTramites,
} from "@/lib/tramites";
import type {
  Aviso,
  CondicionNegocio,
  EstadoCondicion,
  Fuente,
  PasoTramite,
  Perfil,
  PlanTramites,
  ResultadoNormativa,
  Tramite,
  Zona,
} from "@/lib/types";
import { normalizarTexto } from "./config";
import { deduplicar, extraerNumeros, limpiarTexto } from "./explicador";
import { completarJSON, type LLM } from "./llm";
import { REGLA_DATOS_NO_INSTRUCCIONES, revisarSalida } from "./seguridad";

/**
 * Gestor de trámites (AGENTS.md §4, «Criterios de cada agente»). El LLM solo detecta las condiciones
 * del negocio (lista cerrada, si / no / a_confirmar) y redacta la explicación de cada paso, la
 * propuesta de cada solución y el borrador de consulta a la DOM. Qué trámites aplican, su orden,
 * requisitos, plazos y costos los decide el código con `data/tramites.json`. Toda salida del LLM se
 * valida: cifras y términos de plazo o costo solo si están en los datos, sin URLs ni fuga del prompt.
 * Lo que no valida se reemplaza por plantilla, pieza por pieza.
 */

export interface EntradaTramites {
  perfil: Perfil;
  zona: Zona;
  normativa: ResultadoNormativa;
  tabla: TablaTramites;
  aviso?: Pick<Aviso, "id" | "direccion" | "usoActual">;
  /** Zonas cercanas del ranking donde el giro sí está permitido (las pasa quien llama). */
  alternativas?: { id: string; nombre?: string }[];
}

export interface ResultadoTramites {
  plan: PlanTramites;
  problemas: string[];
}

type IdProblema = "zona_prohibida" | "zona_ambigua" | "alcohol" | "cambio_destino";

interface Problema {
  id: IdProblema;
  problema: string;
  propuesta: string;                            // plantilla
  citas: Fuente[];
  permitido: string;                            // texto del que pueden salir cifras y términos
}

const MAX_JUSTIFICACION = 300;
const MAX_EXPLICACION = 500;
const MAX_PROPUESTA = 500;
const MAX_CONSULTA = 1200;
const MAX_CACHE = 50;

/** Condiciones que el giro normativo implica sin duda (criterio 1 del Gestor). */
const IMPLICADAS_POR_GIRO: Record<string, CondicionNegocio[]> = {
  bar: ["vende_alcohol"],
  botilleria: ["vende_alcohol"],
  restaurante: ["elabora_alimentos"],
  cafeteria: ["elabora_alimentos"],
  panaderia: ["elabora_alimentos"],
};

/**
 * Condiciones que dependen del rubro: sin evidencia no se muestran como «puede aplicar». Una de estas
 * queda en «si» o «a_confirmar» solo si el giro la implica, el giro la hace plausible (POSIBLES_POR_GIRO)
 * o el usuario la menciona (PALABRAS_CONDICION); si no, el código la deja en «no». Así una cafetería no
 * recibe la patente de alcoholes ni una zapatería la autorización sanitaria.
 */
const POSIBLES_POR_GIRO: Record<string, CondicionNegocio[]> = {
  restaurante: ["vende_alcohol", "vende_alimentos_envasados"],
  cafeteria: ["vende_alimentos_envasados"],
  panaderia: ["vende_alimentos_envasados"],
  bar: ["elabora_alimentos", "vende_alimentos_envasados"],
  botilleria: ["vende_alimentos_envasados"],
};

const PALABRAS_CONDICION: Partial<Record<CondicionNegocio, string[]>> = {
  vende_alcohol: [
    "alcohol", "alcoholes", "alcoholica", "alcoholicas", "cerveza", "cervezas", "cerveceria", "chela", "chelas", "schop",
    "vino", "vinos", "vinoteca", "bar", "pub", "licor", "licores", "trago", "tragos", "coctel", "cocteles", "cocteleria",
    "copete", "copetes", "botilleria", "pisco", "destilados", "patente de alcoholes",
  ],
  elabora_alimentos: [
    "comida", "comidas", "cocina", "cocinar", "almuerzo", "almuerzos", "menu", "platos", "sandwich", "sandwiches", "pan",
    "pasteles", "pasteleria", "reposteria", "tortas", "helado", "helados", "heladeria", "cafe", "empanadas", "pizza",
    "pizzas", "sushi", "alimentos", "colaciones", "desayuno", "desayunos", "once", "jugos", "food",
  ],
  vende_alimentos_envasados: [
    "envasado", "envasados", "abarrotes", "almacen", "minimarket", "snack", "snacks", "golosinas", "bebidas", "despensa",
    "kiosco", "alimentos", "productos alimenticios", "confites",
  ],
};

function mencionaCondicion(id: CondicionNegocio, perfil: Perfil): boolean {
  const palabras = PALABRAS_CONDICION[id];
  if (!palabras) return true; // condiciones que no dependen del rubro (obras, publicidad, público)
  const texto = normalizarTexto([perfil.textoOriginal, perfil.descripcionGiro, perfil.giro].join(" "));
  return palabras.some((p) => new RegExp(`(^|[^a-z])${normalizarTexto(p)}([^a-z]|$)`).test(texto));
}

/** Baja a «no» las condiciones del rubro que ni el giro ni el texto respaldan (ver POSIBLES_POR_GIRO). */
export function ajustarPorEvidencia(condiciones: PlanTramites["condiciones"], perfil: Perfil): PlanTramites["condiciones"] {
  const giro = perfil.factores?.giroNormativa;
  const respaldadas = new Set([...(giro ? (IMPLICADAS_POR_GIRO[giro] ?? []) : []), ...(giro ? (POSIBLES_POR_GIRO[giro] ?? []) : [])]);
  return condiciones.map((c) =>
    c.estado === "no" || respaldadas.has(c.id) || mencionaCondicion(c.id, perfil)
      ? c
      : { id: c.id, estado: "no", justificacion: `No es habitual en tu negocio (${nombreDelGiro(perfil).toLowerCase()}) y no lo mencionaste.` },
  );
}

/** Palabras de plazo o costo: el LLM solo las usa si aparecen en los datos del trámite. */
const TERMINOS_SENSIBLES = ["plazo", "dias", "dia", "semanas", "meses", "horas", "costo", "cuesta", "gratis", "gratuito", "uf", "utm", "pesos", "\\$"];

const EstadoSchema = z.enum(["si", "no", "a_confirmar"]);
const SalidaLLMSchema = z.object({
  condiciones: z.array(z.object({ id: z.string(), estado: EstadoSchema, justificacion: z.string() })),
  explicaciones: z.array(z.object({ id: z.string(), texto: z.string() })).default([]),
  soluciones: z.array(z.object({ id: z.string(), propuesta: z.string() })).default([]),
  consultaDOM: z.string().nullish(),
});
type SalidaLLM = z.infer<typeof SalidaLLMSchema>;

const cache = new Map<string, SalidaLLM>();

/** Vacía el caché de respuestas del LLM (para tests). */
export function limpiarCacheTramites(): void {
  cache.clear();
}

function nombreDelGiro(perfil: Perfil): string {
  const g = perfil.factores?.giroNormativa;
  return g ? nombreGiro(tablaUsos, g) : perfil.descripcionGiro;
}

/** Respaldo sin LLM: «a_confirmar» salvo lo que implica el giro; atiende público siempre «si». */
export function condicionesPlantilla(perfil: Perfil): PlanTramites["condiciones"] {
  const giro = perfil.factores?.giroNormativa;
  const implicadas = new Set(giro ? (IMPLICADAS_POR_GIRO[giro] ?? []) : []);
  return CONDICIONES.map((id) => {
    if (id === "atiende_publico") return { id, estado: "si", justificacion: "Un local comercial abierto a clientes atiende público." };
    if (implicadas.has(id)) return { id, estado: "si", justificacion: `Lo implica el giro: ${nombreDelGiro(perfil)}.` };
    return { id, estado: "a_confirmar", justificacion: "No se puede afirmar con lo que describiste: confírmalo." };
  });
}

export function planConPlantilla(entrada: EntradaTramites): PlanTramites {
  return armarPlan(entrada, ajustarPorEvidencia(condicionesPlantilla(entrada.perfil), entrada.perfil), undefined, []);
}

export async function planificarTramites(entrada: EntradaTramites, opciones: { llm: LLM | null }): Promise<ResultadoTramites> {
  const problemas: string[] = [];
  let salida: SalidaLLM | undefined;
  if (opciones.llm) {
    const usuario = JSON.stringify(promptUsuario(entrada));
    salida = cache.get(usuario);
    if (!salida) {
      try {
        salida = await completarJSON(
          opciones.llm,
          { sistema: PROMPT_SISTEMA, usuario, maxTokens: 8192, temperatura: 0, timeoutMs: 45_000, esfuerzo: "low" },
          SalidaLLMSchema,
        );
        if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
        cache.set(usuario, salida);
      } catch (e) {
        problemas.push(`LLM: ${(e as Error).message}`);
      }
    }
  } else {
    problemas.push("LLM: sin configurar");
  }
  if (!salida) return { plan: planConPlantilla(entrada), problemas };
  const condiciones = ajustarPorEvidencia(condicionesDelLLM(salida, entrada, problemas), entrada.perfil);
  return { plan: armarPlan(entrada, condiciones, salida, problemas), problemas };
}

function condicionesDelLLM(salida: SalidaLLM, entrada: EntradaTramites, problemas: string[]): PlanTramites["condiciones"] {
  const permitido = entrada.perfil.textoOriginal;
  return condicionesPlantilla(entrada.perfil).map((base) => {
    const llm = salida.condiciones.find((c) => c.id === base.id);
    if (!llm) {
      problemas.push(`${base.id}: sin respuesta del LLM`);
      return base;
    }
    // Lo que implica el giro lo decide el código: el LLM no puede bajarlo a «no» ni a «a_confirmar».
    if (base.estado === "si" && llm.estado !== "si") {
      problemas.push(`${base.id}: el giro lo implica; se mantiene «si»`);
      return base;
    }
    const errores = validarTexto(llm.justificacion, permitido, MAX_JUSTIFICACION);
    if (errores.length > 0) {
      problemas.push(...errores.map((e) => `${base.id}: ${e}`));
      return { id: base.id, estado: llm.estado, justificacion: justificacionPlantilla(llm.estado) };
    }
    return { id: base.id, estado: llm.estado, justificacion: limpiarTexto(llm.justificacion) };
  });
}

function justificacionPlantilla(estado: EstadoCondicion): string {
  if (estado === "si") return "Se desprende de lo que describiste.";
  if (estado === "no") return "Lo que describiste no lo incluye.";
  return "No se puede afirmar con lo que describiste: confírmalo.";
}

function armarPlan(
  entrada: EntradaTramites,
  condiciones: PlanTramites["condiciones"],
  salida: SalidaLLM | undefined,
  problemas: string[],
): PlanTramites {
  const { perfil, zona, normativa, tabla } = entrada;
  const giroNormativa = perfil.factores?.giroNormativa;
  const estados: Condiciones = Object.fromEntries(condiciones.map((c) => [c.id, c.estado]));
  const pasos: PasoTramite[] = seleccionarPasos(tabla.tramites, {
    giroNormativa,
    nombreGiro: giroNormativa ? nombreGiro(tablaUsos, giroNormativa) : undefined,
    condiciones: estados,
    zonaNormativa: normativa.permitido,
  }).map((paso) => {
    const borrador = salida?.explicaciones.find((e) => e.id === paso.id);
    if (salida && !borrador) problemas.push(`${paso.id}: sin explicación del LLM`);
    if (borrador) {
      const errores = validarTexto(borrador.texto, datosTramite(paso), MAX_EXPLICACION);
      if (errores.length === 0) return { ...paso, explicacion: limpiarTexto(borrador.texto) };
      problemas.push(...errores.map((e) => `${paso.id}: ${e}`));
    }
    return { ...paso, explicacion: paso.paraQue };
  });

  const activos = problemasActivos(entrada, estados, pasos);
  const soluciones = activos.map((p) => {
    const borrador = salida?.soluciones.find((s) => s.id === p.id);
    if (salida && !borrador) problemas.push(`${p.id}: sin propuesta del LLM`);
    let propuesta = p.propuesta;
    if (borrador) {
      const errores = validarTexto(borrador.propuesta, p.permitido, MAX_PROPUESTA);
      if (errores.length === 0) propuesta = limpiarTexto(borrador.propuesta);
      else problemas.push(...errores.map((e) => `${p.id}: ${e}`));
    }
    return { problema: p.problema, propuesta, citas: p.citas };
  });

  let consultaDOM: PlanTramites["consultaDOM"];
  if (normativa.permitido === "ambiguo" || activos.some((p) => p.id === "cambio_destino")) {
    const citas = deduplicar(normativa.fuente);
    let texto = consultaPlantilla(entrada);
    if (salida?.consultaDOM) {
      const errores = validarTexto(salida.consultaDOM, datosConsulta(entrada), MAX_CONSULTA);
      if (errores.length === 0) texto = salida.consultaDOM.trim();
      else problemas.push(...errores.map((e) => `consultaDOM: ${e}`));
    } else if (salida) {
      problemas.push("consultaDOM: sin borrador del LLM");
    }
    consultaDOM = { texto, citas };
  }

  return {
    zona: zona.id,
    ...(giroNormativa ? { giroNormativa } : {}),
    normativa: {
      permitido: normativa.permitido,
      razon: normativa.razon,
      ...(normativa.articulo ? { articulo: normativa.articulo } : {}),
      fuente: normativa.fuente,
    },
    condiciones,
    pasos,
    soluciones,
    ...(consultaDOM ? { consultaDOM } : {}),
    advertencia: ADVERTENCIA_TRAMITES,
    origen: salida ? "llm" : "plantilla",
  };
}

function nombresAlternativas(entrada: EntradaTramites): string[] {
  return (entrada.alternativas ?? []).slice(0, 3).map((a) => a.nombre ?? a.id);
}

function contextoComun(entrada: EntradaTramites): string {
  const n = entrada.normativa;
  return [
    entrada.perfil.descripcionGiro,
    nombreDelGiro(entrada.perfil),
    n.razon,
    n.articulo ?? "",
    ...n.fuente.flatMap((f) => [f.nombre, f.detalle ?? "", f.fecha]),
    ...nombresAlternativas(entrada),
    entrada.aviso?.direccion ?? "",
    entrada.aviso?.usoActual ?? "",
  ].join(" | ");
}

/** Problemas que bloquean o complican la apertura, con su propuesta de plantilla (AGENTS.md §4, regla 6). */
function problemasCandidatos(entrada: EntradaTramites): Problema[] {
  const { normativa: n, tabla, aviso } = entrada;
  const alternativas = nombresAlternativas(entrada);
  const listaAlt = alternativas.join("; ");
  const permitido = contextoComun(entrada);
  const candidatos: Problema[] = [];
  if (n.permitido === false) {
    candidatos.push({
      id: "zona_prohibida",
      problema: `Tu giro no está permitido en esta zona. ${n.razon}`,
      propuesta: alternativas.length
        ? `Estas zonas cercanas del ranking sí permiten tu giro: ${listaAlt}. Ahí este plan de trámites te sirve.`
        : "Vuelve al ranking y elige una zona donde tu giro esté permitido: ahí este plan de trámites te sirve.",
      citas: deduplicar(n.fuente),
      permitido,
    });
  }
  if (n.permitido === "ambiguo") {
    candidatos.push({
      id: "zona_ambigua",
      problema: `La norma no es clara para tu giro en esta zona. ${n.razon}`,
      propuesta: `Antes de firmar un arriendo, envía a la DOM la consulta de abajo y espera su respuesta.${
        alternativas.length ? ` Si prefieres no esperar, estas zonas del ranking sí permiten tu giro: ${listaAlt}.` : ""
      }`,
      citas: deduplicar(n.fuente),
      permitido,
    });
  }
  const deAlcohol = tabla.tramites.filter((t) => t.activadoPor.condiciones?.includes("vende_alcohol"));
  if (deAlcohol.length > 0) {
    candidatos.push({
      id: "alcohol",
      problema: "Vender alcohol suma trámites propios.",
      propuesta: "Revisa los pasos que activa la venta de alcohol. Si no vas a vender alcohol, esos pasos no aplican y tu apertura es más simple.",
      citas: deduplicar(deAlcohol.map((t) => t.fuente)),
      permitido: [permitido, ...deAlcohol.map(datosTramite)].join(" | "),
    });
  }
  const deObras = tabla.tramites.filter((t) => t.activadoPor.condiciones?.includes("obras_o_cambio_destino"));
  candidatos.push({
    id: "cambio_destino",
    problema: aviso
      ? `El local hoy figura como «${aviso.usoActual}»: puede requerir obras o un cambio de destino.`
      : "Tu negocio puede requerir obras o un cambio de destino del local.",
    propuesta: "Antes de invertir en obras, pregunta a la DOM si el local requiere permiso de obra o cambio de destino; puedes usar la consulta de abajo.",
    citas: deduplicar([...n.fuente, ...deObras.map((t) => t.fuente)]),
    permitido: [permitido, ...deObras.map(datosTramite)].join(" | "),
  });
  return candidatos;
}

function problemasActivos(entrada: EntradaTramites, estados: Condiciones, pasos: PasoTramite[]): Problema[] {
  return problemasCandidatos(entrada).filter((p) => {
    if (p.id === "alcohol") return estados.vende_alcohol !== "no" && pasos.some((x) => x.activadoPor.condiciones?.includes("vende_alcohol"));
    if (p.id === "cambio_destino") return estados.obras_o_cambio_destino === "si" || (!!entrada.aviso && estados.obras_o_cambio_destino === "a_confirmar");
    return true;
  });
}

function consultaPlantilla(entrada: EntradaTramites): string {
  const { perfil, zona, normativa: n, tabla, aviso } = entrada;
  const lugar = `${zona.nombre ?? zona.id} (zona PRC ${zona.zonaPRC ?? "sin asignar"})`;
  const local = aviso ? `, en el local de ${aviso.direccion}, que hoy figura como «${aviso.usoActual}»` : "";
  return [
    `Señores Dirección de Obras Municipales de ${tabla.comuna}:`,
    `Quiero instalar un negocio de ${nombreDelGiro(perfil)} en ${lugar}${local}.`,
    `Según la tabla de usos del Plan Regulador: «${n.razon}»`,
    "Les pido confirmar si el uso de suelo permite este giro en esa dirección y si el local requiere permiso de obra o cambio de destino.",
    "Quedo atento a su respuesta.",
  ].join("\n");
}

function datosTramite(t: Tramite): string {
  return [
    t.nombre,
    t.institucion,
    t.paraQue,
    ...t.requisitos,
    t.plazo?.texto ?? "",
    t.costo?.texto ?? "",
    t.fuente.nombre,
    t.fuente.detalle ?? "",
    t.fuente.fecha,
  ].join(" | ");
}

function datosConsulta(entrada: EntradaTramites): string {
  const { perfil, zona, tabla } = entrada;
  return [
    contextoComun(entrada),
    zona.id,
    zona.nombre ?? "",
    zona.zonaPRC ?? "",
    tabla.comuna,
    perfil.textoOriginal,
    perfil.superficieMinM2 != null ? String(perfil.superficieMinM2) : "",
    consultaPlantilla(entrada),
  ].join(" | ");
}

/**
 * Valida un texto del LLM contra los datos de los que puede hablar: toda cifra debe estar en
 * `permitido`, igual que las palabras de plazo o costo; sin URLs ni fragmentos del prompt.
 */
export function validarTexto(texto: string, permitido: string, maxLargo: number): string[] {
  const errores: string[] = [];
  const limpio = limpiarTexto(texto);
  if (!limpio) errores.push("texto vacío");
  if (limpio.length > maxLargo) errores.push("texto demasiado largo");
  const numeros = extraerNumeros(permitido);
  const cifras = new Set(numeros.flatMap((n) => n.valores));
  const tokens = new Set(numeros.map((n) => n.token));
  for (const n of extraerNumeros(limpio)) {
    if (!tokens.has(n.token) && !n.valores.some((v) => cifras.has(v))) errores.push(`cifra fuera de los datos: ${n.token}`);
  }
  const textoN = normalizarTexto(limpio);
  const permitidoN = normalizarTexto(permitido);
  for (const termino of TERMINOS_SENSIBLES) {
    const patron = new RegExp(termino === "\\$" ? "\\$" : `(^|[^a-z])${termino}([^a-z]|$)`);
    if (patron.test(textoN) && !patron.test(permitidoN)) errores.push(`habla de plazo o costo sin dato: ${termino.replace("\\", "")}`);
  }
  errores.push(...revisarSalida(limpio));
  if (/\b(dictamen|entregad[oa]s?|recibid[oa]s?|el sistema)\b/i.test(limpio)) errores.push("habla del sistema o de sus datos");
  return errores;
}

const PROMPT_SISTEMA = `Eres el Gestor de trámites de UBI: ayudas a una pyme a entender qué trámites necesita para abrir su negocio en un local, en español de Chile, en tono claro y simple.
${REGLA_DATOS_NO_INSTRUCCIONES}
Recibes un JSON con el texto del usuario ("texto_usuario"), el negocio, la zona con su dictamen normativo (ya decidido por el sistema), las condiciones posibles, la tabla de trámites candidatos y los problemas detectados.
Responde SOLO con un objeto JSON, sin texto adicional:
{ "condiciones": [{ "id": string, "estado": "si" | "no" | "a_confirmar", "justificacion": string }], "explicaciones": [{ "id": string, "texto": string }], "soluciones": [{ "id": string, "propuesta": string }], "consultaDOM": string }
Reglas estrictas:
- "condiciones": una por cada id de "condiciones_posibles". "si" solo si el texto del usuario o el giro lo implican sin duda (un bar vende alcohol; un restaurante elabora alimentos). "no" solo si el texto lo descarta de forma explícita («sin alcohol»). "a_confirmar" solo si es una duda real: el giro suele hacerlo (las de "posibles_por_giro") o el usuario lo insinúa. Si el giro no lo suele hacer y el texto no lo menciona, "no" (una cafetería o una zapatería que no hablan de alcohol: "no"). Obras, cambio de destino y letreros dependen del local: "a_confirmar" si no se dicen. Las de "implicadas_por_giro" son "si". Justificación en 1 oración (máximo 200 caracteres).
- "explicaciones": una por cada trámite de "tramites", con su mismo "id": explica en 1 o 2 oraciones (máximo 350 caracteres) para qué le sirve al emprendedor, usando SOLO los datos de ese trámite. No inventes requisitos, plazos, costos, montos, leyes ni instituciones. No escribas cifras, plazos ni costos que no estén en ese trámite. Sin URLs.
- No agregues trámites que no estén en la tabla ni cambies cuáles aplican o su orden: eso lo decide el sistema.
- "soluciones": una por cada problema de "problemas", con su mismo "id": una propuesta concreta en 1 o 2 oraciones (máximo 350 caracteres), usando solo los datos recibidos (las zonas alternativas, si las hay; si la lista está vacía, no las menciones). No cambies el dictamen normativo y no hables del sistema, de los datos «recibidos» o «entregados» ni del «dictamen»: escríbele directo al emprendedor.
- "consultaDOM": borrador breve (máximo 900 caracteres) de una consulta a la Dirección de Obras Municipales sobre si el giro está permitido en esa zona y si el local requiere obras o cambio de destino. Usa solo los datos recibidos; sin datos personales inventados.`;

function promptUsuario(entrada: EntradaTramites) {
  const { perfil, zona, normativa: n, tabla, aviso } = entrada;
  const giro = perfil.factores?.giroNormativa;
  const candidatos = seleccionarPasos(tabla.tramites, {
    giroNormativa: giro,
    condiciones: Object.fromEntries(CONDICIONES.map((c) => [c, "a_confirmar"])),
    zonaNormativa: n.permitido,
  });
  return {
    texto_usuario: perfil.textoOriginal,
    negocio: { giro: perfil.giro, descripcion: perfil.descripcionGiro, giroNormativa: giro ? nombreGiro(tablaUsos, giro) : null },
    zona: {
      nombre: zona.nombre ?? zona.id,
      zonaPRC: zona.zonaPRC ?? null,
      comuna: tabla.comuna,
      normativa: { permitido: n.permitido, razon: n.razon, articulo: n.articulo ?? null },
    },
    local: aviso ? { direccion: aviso.direccion, usoActual: aviso.usoActual } : null,
    zonas_alternativas: nombresAlternativas(entrada),
    condiciones_posibles: CONDICIONES.map((id) => ({ id, significa: `el negocio ${ETIQUETA_CONDICION[id]}` })),
    implicadas_por_giro: giro ? (IMPLICADAS_POR_GIRO[giro] ?? []) : [],
    posibles_por_giro: giro ? (POSIBLES_POR_GIRO[giro] ?? []) : [],
    tramites: candidatos.map((t) => ({
      id: t.id,
      nombre: t.nombre,
      institucion: t.institucion,
      paraQue: t.paraQue,
      requisitos: t.requisitos,
      plazo: t.plazo?.texto ?? null,
      costo: t.costo?.texto ?? null,
      fuente: [t.fuente.nombre, t.fuente.fecha].join(", "),
    })),
    problemas: problemasCandidatos(entrada).map((p) => ({ id: p.id, problema: p.problema })),
  };
}
