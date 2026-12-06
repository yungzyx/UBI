import { z } from "zod";
import { COMUNAS_PREDETERMINADAS, comunaDeZona, type ComunaUBI } from "@/lib/comunas";
import type { PerfilConUbicacion } from "@/lib/motor";
import type { Deliberacion, ResultadoAnalisis } from "@/lib/types";
import { analizar, type DependenciasAnalisis } from "./analizar";
import { respuestaBloqueo, type OpcionesEndpoint } from "./endpoint";
import { BloqueoGuardian } from "./guardian";
import { buscarCaso, CASOS_DEMO, casoExacto, type CasoDemo } from "./plan-b";
import { PreguntaAnalisis } from "./coherencia";
import { mensajeSeguridad, normalizarEntrada, revisarEntrada } from "./seguridad";

/**
 * POST /api/analizar/stream: el mismo análisis que /api/analizar, pero contado en vivo. Responde
 * NDJSON (un evento JSON por línea) a medida que termina cada etapa, para que la UI arme el top en
 * el mapa y muestre un tiempo estimado en vez de dejar al usuario esperando.
 *
 * Eventos, en orden: inicio → perfil → ranking → resultado. Si algo falla a mitad de camino: error
 * (y, si hay caso del plan B para ese texto, su resultado). Si UBI necesita preguntar antes de buscar
 * (Guardián o revisión de coherencia): inicio → pregunta (y nada más). Un texto bloqueado por seguridad
 * responde 422 en JSON antes de abrir el stream, igual que /api/analizar.
 */

export type EtapaVivo = "interprete" | "motor" | "textos";
export const ETAPAS_VIVO: EtapaVivo[] = ["interprete", "motor", "textos"];

type ResultadoParcial = Omit<ResultadoAnalisis, "explicacion" | "deliberacion">;

export type EventoVivo =
  | { tipo: "inicio"; etapas: EtapaVivo[]; estimacionMs: number }
  | { tipo: "perfil"; perfil: PerfilConUbicacion; zonasPorAnalizar: number; comunas: ComunaUBI[]; estimacionRestanteMs: number }
  | { tipo: "ranking"; resultado: ResultadoParcial; estimacionRestanteMs: number }
  /** Con `deliberacionPendiente`, la Deliberación llega después en su propio evento (y ese cierra el stream). */
  | { tipo: "resultado"; resultado: ResultadoAnalisis; planB?: string; deliberacionPendiente?: true }
  /** La Deliberación del top, cuando terminó después del Explicador. Sin `deliberacion` si no la hubo. */
  | { tipo: "deliberacion"; deliberacion?: Deliberacion }
  | { tipo: "error"; mensaje: string; planB: boolean; bloqueado?: boolean }
  /** UBI pregunta antes de buscar: la UI muestra la pregunta y manda la respuesta con este mensaje en el historial. */
  | { tipo: "pregunta"; mensaje: string; sugerencias: string[] };

const CuerpoSchema = z.object({
  texto: z.string().trim().min(1).max(2000),
  historial: z.array(z.string().trim().min(1).max(2000)).max(5).optional(),
  planB: z.boolean().optional(),
});

export interface OpcionesStream extends OpcionesEndpoint {
  /** Pausas del plan B entre perfil, ranking y resultado (ms). En tests, [0, 0, 0]. */
  pausasPlanB?: [number, number, number];
}

/**
 * Estimaciones (ms). El motor tiene un costo fijo (cachés, normativa) y uno por zona. El por zona se
 * recalibra solo con corridas grandes: una primera búsqueda chica y en frío lo inflaba (~190 s en pantalla).
 */
const ESTIMACION = { interpreteLLM: 4000, textosLLM: 4000, sinLLM: 50, motorBase: 500 };
const ZONAS_PARA_CALIBRAR = 1000;
let msPorZona = 0.5;

function estimarMotor(zonas: number): number {
  return ESTIMACION.motorBase + zonas * msPorZona;
}

export async function atenderAnalizarStream(
  req: Request,
  deps: DependenciasAnalisis,
  opciones: OpcionesStream = {},
): Promise<Response> {
  const casos = opciones.casos ?? CASOS_DEMO;
  const cuerpo = CuerpoSchema.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) {
    return Response.json(
      { error: "Se espera un JSON { texto: string, historial?: string[] } con textos de 1 a 2000 caracteres." },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
  const texto = normalizarEntrada(cuerpo.data.texto);
  const historial = (cuerpo.data.historial ?? []).map(normalizarEntrada);
  // Todo lo que escribió el usuario pasa por la capa 1, también los mensajes anteriores.
  for (const mensaje of [...historial, texto]) {
    const veredicto = revisarEntrada(mensaje);
    if (veredicto.veredicto !== "permitir") {
      console.warn("[analizar/stream] bloqueado por seguridad:", veredicto.motivo);
      return respuestaBloqueo(veredicto);
    }
  }
  const url = new URL(req.url);
  const flag =
    opciones.planBForzado ||
    cuerpo.data.planB === true ||
    ["1", "true"].includes(url.searchParams.get("planB") ?? "") ||
    ["1", "true"].includes(req.headers.get("x-ubi-plan-b") ?? "");
  const textoCaso = [...historial, texto].join(". ");
  const casoForzado = flag ? (buscarCaso(textoCaso, casos) ?? buscarCaso(texto, casos) ?? casos[0]) : undefined;
  const pausas = opciones.pausasPlanB ?? [600, 1200, 1500];

  const codificador = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enviar = (evento: EventoVivo) => controller.enqueue(codificador.encode(JSON.stringify(evento) + "\n"));
      try {
        if (casoForzado) {
          await reproducirCaso(casoForzado, enviar, pausas, "flag");
          return;
        }
        const conLLM = deps.llm !== null;
        const interprete = conLLM ? ESTIMACION.interpreteLLM : ESTIMACION.sinLLM;
        const textos = conLLM ? ESTIMACION.textosLLM : ESTIMACION.sinLLM;
        const zonasTotal = (await deps.obtenerZonas()).filter((z) => COMUNAS_PREDETERMINADAS.includes(comunaDeZona(z.id))).length;
        // Un texto de los casos del demo puede terminar en el plan B si cae el LLM: ese espera el resultado completo.
        const puedeAdelantar = !casoExacto(texto, casos);
        let adelantado = false;
        enviar({ tipo: "inicio", etapas: ETAPAS_VIVO, estimacionMs: Math.round(interprete + estimarMotor(zonasTotal) + textos) });

        const analisis = await analizar(texto, deps, {
          historial,
          alEtapa: (e) => {
            if (e.tipo === "perfil") {
              enviar({ ...e, estimacionRestanteMs: Math.round(estimarMotor(e.zonasPorAnalizar) + textos) });
            } else if (e.tipo === "motor") {
              if (e.zonas >= ZONAS_PARA_CALIBRAR) msPorZona = Math.min(1.5, Math.max(0.1, e.ms / e.zonas));
            } else if (e.tipo === "ranking") {
              enviar({ tipo: "ranking", resultado: e.resultado, estimacionRestanteMs: textos });
            } else if (puedeAdelantar) {
              enviar({ tipo: "resultado", resultado: e.resultado, deliberacionPendiente: true });
              adelantado = true;
            }
          },
        }).catch((e: unknown) => {
          // Si ya se mostró el resultado, una falla de la Deliberación solo la deja fuera.
          if (!adelantado) throw e;
          console.error("[analizar/stream] falló la deliberación después del resultado", e);
          return null;
        });
        if (adelantado) {
          const deliberacion = analisis?.resultado.deliberacion;
          enviar(deliberacion ? { tipo: "deliberacion", deliberacion } : { tipo: "deliberacion" });
          return;
        }
        if (!analisis) return;
        const motivo = analisis.interprete.motivoFallback;
        const caso = motivo === "sin-llm" || motivo === "error-llm" ? casoExacto(texto, casos) : undefined;
        enviar(caso ? { tipo: "resultado", resultado: caso.resultado, planB: "llm-caido" } : { tipo: "resultado", resultado: analisis.resultado });
      } catch (e) {
        if (e instanceof PreguntaAnalisis) {
          enviar({ tipo: "pregunta", ...e.pregunta });
          return;
        }
        if (e instanceof BloqueoGuardian) {
          console.warn("[analizar/stream] bloqueado por el Guardián:", e.veredicto.veredicto);
          enviar({ tipo: "error", mensaje: mensajeSeguridad(e.veredicto), planB: false, bloqueado: true });
          return;
        }
        console.error("[analizar/stream] error en el pipeline", e);
        const caso = casoExacto(texto, casos);
        enviar({ tipo: "error", mensaje: "No se pudo completar el análisis.", planB: Boolean(caso) });
        if (caso) enviar({ tipo: "resultado", resultado: caso.resultado, planB: "error" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-ubi-seguridad": "permitir",
      ...(casoForzado ? { "x-ubi-plan-b": "flag", "x-ubi-caso": casoForzado.id } : {}),
    },
  });
}

const dormir = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

/** Plan B en vivo: las mismas etapas que un análisis real, con pausas cortas. */
async function reproducirCaso(
  caso: CasoDemo,
  enviar: (e: EventoVivo) => void,
  [p1, p2, p3]: [number, number, number],
  motivo: string,
): Promise<void> {
  const r = caso.resultado;
  const { explicacion: _explicacion, deliberacion: _deliberacion, ...parcial } = r;
  const comunas = [...new Set(r.zonas.map((z) => comunaDeZona(z.id)))];
  enviar({ tipo: "inicio", etapas: ETAPAS_VIVO, estimacionMs: p1 + p2 + p3 });
  await dormir(p1);
  enviar({
    tipo: "perfil",
    perfil: r.perfil as PerfilConUbicacion,
    zonasPorAnalizar: r.todas.length + r.descartadas.length,
    comunas,
    estimacionRestanteMs: p2 + p3,
  });
  await dormir(p2);
  enviar({ tipo: "ranking", resultado: parcial, estimacionRestanteMs: p3 });
  await dormir(p3);
  enviar({ tipo: "resultado", resultado: r, planB: motivo });
}
