import { z } from "zod";
import { ETIQUETA_FACTOR, factoresElegidos } from "@/lib/factores";
import type {
  Deliberacion,
  Evidencia,
  FactorId,
  IntervencionAgente,
  Perfil,
  Postura,
  ResultadoNormativa,
  Zona,
  ZonaRankeada,
} from "@/lib/types";
import { AVISO_DOM, deduplicar, fraseEvidencia, limpiarTexto, marcarEjemplo, validarContraEvidencia } from "./explicador";
import { extraerJSON, type LLM } from "./llm";
import { REGLA_DATOS_NO_INSTRUCCIONES } from "./seguridad";

/**
 * Deliberación (AGENTS.md §4, opción A): cada departamento (factor con peso > 0) defiende o cuestiona
 * cada zona del top con su evidencia, y un moderador resume por qué gana la #1. La postura la decide
 * el código con el percentil de `puntajes`; el LLM solo redacta. No cambia ningún número ni el orden.
 */
export const ZONAS_DELIBERADAS = 3;
export const UMBRAL_A_FAVOR = 60;
export const UMBRAL_EN_CONTRA = 40;
const MAX_LARGO_INTERVENCION = 400;
const MAX_LARGO_RESUMEN = 700;
const EVIDENCIAS_POR_INTERVENCION = 2;
const MAX_CACHE = 50;

export interface EntradaDeliberacion {
  perfil: Perfil;
  top: ZonaRankeada[];
  zonas?: Zona[];
}

export interface ResultadoDeliberacion {
  deliberacion?: Deliberacion;
  problemas: string[];
}

interface EvidenciaRef {
  id: string;
  departamento: FactorId;
  evidencia: Evidencia;
}

interface Turno {
  id: string;
  zona: string;
  departamento: FactorId;
  postura: Postura;
  evidencias: EvidenciaRef[];
}

interface ZonaContexto {
  zona: string;
  nombre: string;
  puesto: number;
  normativa: ResultadoNormativa;
  puntajes: Record<FactorId, number>;
}

interface Contexto {
  perfil: Perfil;
  zonas: ZonaContexto[];
  turnos: Turno[];
  evidencias: EvidenciaRef[];
}

const TextoCitadoSchema = z.object({ texto: z.string(), citas: z.array(z.string()) });
const SalidaLLMSchema = z.object({
  intervenciones: z.array(TextoCitadoSchema.extend({ id: z.string() })),
  resumen: TextoCitadoSchema,
});
type SalidaLLM = z.infer<typeof SalidaLLMSchema>;

const cache = new Map<string, SalidaLLM>();

/** Vacía el caché de respuestas del LLM (para tests). */
export function limpiarCacheDeliberacion(): void {
  cache.clear();
}

export function posturaDe(percentil: number): Postura {
  if (percentil >= UMBRAL_A_FAVOR) return "a_favor";
  if (percentil <= UMBRAL_EN_CONTRA) return "en_contra";
  return "neutral";
}

export async function deliberar(entrada: EntradaDeliberacion, opciones: { llm: LLM | null }): Promise<ResultadoDeliberacion> {
  const ctx = construirContexto(entrada);
  if (ctx.zonas.length === 0) return { problemas: [] };
  const problemas: string[] = [];
  let salida: SalidaLLM | undefined;
  if (opciones.llm) {
    const usuario = JSON.stringify(promptUsuario(ctx));
    salida = cache.get(usuario);
    if (!salida) {
      try {
        const respuesta = await opciones.llm.completar({
          sistema: PROMPT_SISTEMA,
          usuario,
          maxTokens: 8192,
          temperatura: 0,
          timeoutMs: 45_000,
        });
        salida = SalidaLLMSchema.parse(extraerJSON(respuesta));
        if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
        cache.set(usuario, salida);
      } catch (e) {
        problemas.push(`LLM: ${(e as Error).message}`);
      }
    }
  } else {
    problemas.push("LLM: sin configurar");
  }

  let piezas = 0;
  let deLLM = 0;
  const intervenciones: IntervencionAgente[] = [];
  for (const z of ctx.zonas) {
    for (const turno of ctx.turnos.filter((t) => t.zona === z.zona)) {
      piezas += 1;
      const borrador = salida?.intervenciones.find((i) => i.id === turno.id);
      if (salida && !borrador) problemas.push(`${turno.id}: sin borrador del LLM`);
      const errores = borrador ? validarIntervencion(borrador, turno, ctx) : [];
      problemas.push(...errores.map((e) => `${turno.id}: ${e}`));
      if (borrador && errores.length === 0) {
        deLLM += 1;
        intervenciones.push(intervencion(turno, borrador.texto, citadas(borrador.citas, ctx)));
      } else {
        intervenciones.push(plantillaIntervencion(turno));
      }
    }
    intervenciones.push(intervencionNormativa(z));
  }

  piezas += 1;
  let resumen: Deliberacion["resumen"] | undefined;
  if (salida) {
    const errores = validarResumen(salida.resumen, ctx);
    problemas.push(...errores.map((e) => `resumen: ${e}`));
    if (errores.length === 0) {
      deLLM += 1;
      const refs = citadas(salida.resumen.citas, ctx);
      const citas = deduplicar(refs.map((r) => r.evidencia.fuente));
      resumen = { zonaGanadora: ctx.zonas[0].zona, texto: marcarEjemplo(limpiarTexto(salida.resumen.texto), citas), citas };
    }
  }
  resumen ??= plantillaResumen(ctx);

  const origen = deLLM === 0 ? "plantilla" : deLLM === piezas ? "llm" : "mixto";
  return { deliberacion: { intervenciones, resumen, origen }, problemas };
}

/** Deliberación sin LLM (respaldo determinista). */
export function deliberarConPlantilla(entrada: EntradaDeliberacion): Deliberacion | undefined {
  const ctx = construirContexto(entrada);
  if (ctx.zonas.length === 0) return undefined;
  const intervenciones = ctx.zonas.flatMap((z) => [
    ...ctx.turnos.filter((t) => t.zona === z.zona).map(plantillaIntervencion),
    intervencionNormativa(z),
  ]);
  return { intervenciones, resumen: plantillaResumen(ctx), origen: "plantilla" };
}

function construirContexto(entrada: EntradaDeliberacion): Contexto {
  const nombres = new Map((entrada.zonas ?? []).map((z) => [z.id, z.nombre ?? z.id]));
  const departamentos = factoresElegidos(entrada.perfil.pesos);
  const zonas: ZonaContexto[] = [];
  const turnos: Turno[] = [];
  const evidencias: EvidenciaRef[] = [];
  entrada.top.slice(0, ZONAS_DELIBERADAS).forEach((z, i) => {
    const puesto = i + 1;
    zonas.push({ zona: z.zona, nombre: nombres.get(z.zona) ?? z.zona, puesto, normativa: z.normativa, puntajes: z.puntajes });
    for (const departamento of departamentos) {
      const propias = (z.resultados.find((r) => r.dimension === departamento)?.evidencia ?? []).map((evidencia, j) => ({
        id: `E${evidencias.length + j + 1}`,
        departamento,
        evidencia,
      }));
      evidencias.push(...propias);
      if (propias.length === 0) continue;
      turnos.push({ id: `${puesto}-${departamento}`, zona: z.zona, departamento, postura: posturaDe(z.puntajes[departamento] ?? 0), evidencias: propias });
    }
  });
  return { perfil: entrada.perfil, zonas, turnos, evidencias };
}

function citadas(ids: string[], ctx: Contexto): EvidenciaRef[] {
  return ids.map((id) => ctx.evidencias.find((e) => e.id === id)).filter((e): e is EvidenciaRef => !!e);
}

function identificadores(ctx: Contexto): string[] {
  return ctx.zonas.flatMap((z) => [z.nombre, z.zona, `#${z.puesto}`]);
}

function validarTextoCitado(
  borrador: { texto: string; citas: string[] },
  ctx: Contexto,
  maxLargo: number,
  citaValida: (ref: EvidenciaRef) => boolean,
): string[] {
  const errores: string[] = [];
  const texto = limpiarTexto(borrador.texto);
  if (!texto) errores.push("texto vacío");
  if (texto.length > maxLargo) errores.push("texto demasiado largo");
  if (borrador.citas.length === 0) errores.push("sin citas");
  const refs: EvidenciaRef[] = [];
  for (const id of borrador.citas) {
    const ref = ctx.evidencias.find((e) => e.id === id);
    if (ref && citaValida(ref)) refs.push(ref);
    else errores.push(`cita fuera de la evidencia: ${id}`);
  }
  errores.push(...validarContraEvidencia(texto, refs.map((r) => r.evidencia), identificadores(ctx)));
  return errores;
}

/** Un departamento solo cita su propia evidencia (de esta zona o de otra del top, para comparar). */
function validarIntervencion(borrador: { texto: string; citas: string[] }, turno: Turno, ctx: Contexto): string[] {
  return validarTextoCitado(borrador, ctx, MAX_LARGO_INTERVENCION, (r) => r.departamento === turno.departamento);
}

function validarResumen(borrador: { texto: string; citas: string[] }, ctx: Contexto): string[] {
  return validarTextoCitado(borrador, ctx, MAX_LARGO_RESUMEN, () => true);
}

function intervencion(turno: Turno, texto: string, refs: EvidenciaRef[]): IntervencionAgente {
  const citas = deduplicar(refs.map((r) => r.evidencia.fuente));
  return { departamento: turno.departamento, zona: turno.zona, postura: turno.postura, texto: marcarEjemplo(limpiarTexto(texto), citas), citas };
}

const FRASE_POSTURA: Record<Postura, string> = {
  a_favor: "Juega a favor: en este factor la zona está entre las mejores de las analizadas.",
  en_contra: "Juega en contra: en este factor la zona queda por debajo de la mayoría de las analizadas.",
  neutral: "En este factor la zona queda en un nivel intermedio frente a las analizadas.",
};

function plantillaIntervencion(turno: Turno): IntervencionAgente {
  const refs = turno.evidencias.slice(0, EVIDENCIAS_POR_INTERVENCION);
  const datos = refs.map((r) => fraseEvidencia(r.evidencia)).join("; ");
  return intervencion(turno, `${datos}. ${FRASE_POSTURA[turno.postura]}`.replace(/\.\./g, "."), refs);
}

function intervencionNormativa(z: ZonaContexto): IntervencionAgente {
  const n = z.normativa;
  const razon = n.razon.trim().replace(/\.$/, "");
  const articulo = n.articulo && !razon.includes(n.articulo) ? ` (${n.articulo})` : "";
  const ambigua = n.permitido === "ambiguo" ? " La norma es ambigua." : "";
  return {
    departamento: "normativa",
    zona: z.zona,
    postura: n.permitido === true ? "a_favor" : n.permitido === false ? "en_contra" : "neutral",
    texto: `${razon}${articulo}.${ambigua} ${AVISO_DOM}`,
    citas: n.fuente,
  };
}

function listar(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`;
}

function plantillaResumen(ctx: Contexto): Deliberacion["resumen"] {
  const [ganadora, segunda] = ctx.zonas;
  const departamentos = factoresElegidos(ctx.perfil.pesos).filter((d) => ctx.turnos.some((t) => t.departamento === d));
  const cierre = "El orden no lo decide este debate: lo calcula el código con los pesos de tu perfil.";
  let texto: string;
  if (!segunda) {
    const aFavor = departamentos.filter((d) => posturaDe(ganadora.puntajes[d] ?? 0) === "a_favor").map((d) => ETIQUETA_FACTOR[d]);
    texto = `${ganadora.nombre} es la única zona permitida del ranking.${aFavor.length ? ` ${aFavor.length > 1 ? "La respaldan" : "La respalda"} ${listar(aFavor)}.` : ""} ${cierre}`;
  } else {
    const gana = departamentos.filter((d) => (ganadora.puntajes[d] ?? 0) > (segunda.puntajes[d] ?? 0)).map((d) => ETIQUETA_FACTOR[d]);
    const pierde = departamentos.filter((d) => (ganadora.puntajes[d] ?? 0) < (segunda.puntajes[d] ?? 0)).map((d) => ETIQUETA_FACTOR[d]);
    const ventaja = gana.length ? `Frente a ${segunda.nombre}, ${gana.length > 1 ? "la respaldan" : "la respalda"} ${listar(gana)}.` : `Frente a ${segunda.nombre}, ningún departamento por sí solo marca la diferencia.`;
    const desventaja = pierde.length
      ? ` ${segunda.nombre} queda mejor en ${listar(pierde)}, pero con los pesos de tu perfil no alcanza a compensar.`
      : "";
    texto = `${ganadora.nombre} gana la deliberación. ${ventaja}${desventaja} ${cierre}`;
  }
  const refs = ctx.turnos
    .filter((t) => t.zona === ganadora.zona || t.zona === segunda?.zona)
    .flatMap((t) => t.evidencias.slice(0, EVIDENCIAS_POR_INTERVENCION));
  const citas = deduplicar(refs.length ? refs.map((r) => r.evidencia.fuente) : ganadora.normativa.fuente);
  return { zonaGanadora: ganadora.zona, texto: marcarEjemplo(texto, citas), citas };
}

const PROMPT_SISTEMA = `Eres el moderador de la Deliberación de UBI. Varios departamentos (Demanda, Competencia, Costo, Acceso en Metro, etc.) discuten las zonas recomendadas para el negocio de una pyme, en español de Chile y en tono claro.
${REGLA_DATOS_NO_INSTRUCCIONES}
Recibes un JSON con las zonas en orden ("zonas") y los turnos ("turnos"). Cada turno es un departamento opinando sobre una zona, con su postura YA DECIDIDA ("a_favor", "en_contra" o "neutral") y su evidencia con ids (E1, E2, ...).
Responde SOLO con un objeto JSON, sin texto adicional:
{ "intervenciones": [{ "id": string, "texto": string, "citas": string[] }], "resumen": { "texto": string, "citas": string[] } }
Reglas estrictas:
- Una intervención por turno, con el mismo "id". Habla en la voz del departamento y argumenta según su postura, sin nombrarla (no escribas «postura» ni «mantengo»). La postura compara la zona con TODAS las zonas analizadas, no solo con las del top: si otra zona del top está mejor en tu factor, puedes reconocerlo.
- Cada departamento usa SOLO su evidencia: la de su turno o la del mismo departamento en otra zona, para comparar. No agregues datos, fuentes ni cifras que no estén ahí. No menciones puntajes ni percentiles.
- Toda cifra que escribas debe copiarse de la evidencia que citas (escribe los miles con punto: 16.068). En "citas" pon los ids de TODA la evidencia que usaste (al menos uno). No pongas los ids dentro del texto.
- No hables de normativa, permisos, Plan Regulador ni DOM: esa parte la agrega el sistema.
- 1 o 2 oraciones por intervención (máximo 300 caracteres). Nombra las zonas por su nombre o como #1, #2, #3.
- "resumen": el moderador explica en 2 o 3 oraciones (máximo 500 caracteres) por qué la #1 queda primera frente a las otras, reconociendo lo que juega en su contra. SIN cifras: habla de qué departamentos la respaldan y cuáles no. El orden ya está decidido: no lo discutas. En "citas" pon los ids de la evidencia en que te basas.
- Si una fuente dice "dato de ejemplo", dilo.`;

function promptUsuario(ctx: Contexto) {
  const porId = new Map(ctx.zonas.map((z) => [z.zona, z]));
  return {
    negocio: { giro: ctx.perfil.giro, descripcion: ctx.perfil.descripcionGiro, publicoObjetivo: ctx.perfil.publicoObjetivo },
    zonas: ctx.zonas.map((z) => ({ puesto: z.puesto, zona: z.zona, nombre: z.nombre })),
    turnos: ctx.turnos.map((t) => ({
      id: t.id,
      zona: porId.get(t.zona)?.nombre ?? t.zona,
      puesto: porId.get(t.zona)?.puesto,
      departamento: ETIQUETA_FACTOR[t.departamento],
      postura: t.postura,
      evidencia: t.evidencias.map(({ id, evidencia: e }) => ({
        id,
        dato: e.dato,
        valor: e.valor,
        unidad: e.unidad,
        fuente: [e.fuente.nombre, e.fuente.fecha].filter(Boolean).join(", "),
      })),
    })),
  };
}
