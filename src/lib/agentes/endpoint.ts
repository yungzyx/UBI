import { z } from "zod";
import { analizar, type DependenciasAnalisis } from "./analizar";
import { buscarCaso, CASOS_DEMO, casoExacto, type CasoDemo } from "./plan-b";
import { BloqueoGuardian } from "./guardian";
import {
  mensajeSeguridad,
  normalizarEntrada,
  PREGUNTA_GIRO,
  revisarEntrada,
  SUGERENCIAS_GIRO,
  type VeredictoSeguridad,
} from "./seguridad";

const CuerpoSchema = z.object({
  texto: z.string().trim().min(1).max(2000),
  planB: z.boolean().optional(),
});

export interface OpcionesEndpoint {
  casos?: CasoDemo[];
  planBForzado?: boolean;
}

type MotivoPlanB = "flag" | "llm-caido" | "error";

const SIN_CACHE = { "cache-control": "no-store" };

export async function atenderAnalizar(
  req: Request,
  deps: DependenciasAnalisis,
  opciones: OpcionesEndpoint = {},
): Promise<Response> {
  const casos = opciones.casos ?? CASOS_DEMO;
  const cuerpo = CuerpoSchema.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) {
    return Response.json(
      { error: "Se espera un JSON { texto: string } con entre 1 y 2000 caracteres." },
      { status: 400, headers: SIN_CACHE },
    );
  }
  const texto = normalizarEntrada(cuerpo.data.texto);
  const veredicto = revisarEntrada(texto);
  if (veredicto.veredicto !== "permitir") {
    // Nunca se sirve el plan B para un texto bloqueado. Se registra el motivo, no el texto.
    console.warn("[analizar] bloqueado por seguridad:", veredicto.motivo);
    return respuestaBloqueo(veredicto);
  }
  const url = new URL(req.url);
  const flag =
    opciones.planBForzado ||
    cuerpo.data.planB === true ||
    ["1", "true"].includes(url.searchParams.get("planB") ?? "") ||
    ["1", "true"].includes(req.headers.get("x-ubi-plan-b") ?? "");

  if (flag) {
    const caso = buscarCaso(texto, casos) ?? casos[0];
    if (caso) return servirCaso(caso, "flag");
  }

  try {
    const { resultado, interprete, explicador, deliberacion, guardian } = await analizar(texto, deps);
    const llmCaido = interprete.motivoFallback === "sin-llm" || interprete.motivoFallback === "error-llm";
    if (llmCaido) {
      const caso = casoExacto(texto, casos);
      if (caso) return servirCaso(caso, "llm-caido");
    }
    if (interprete.detalle || explicador.problemas.length > 0 || deliberacion.problemas.length > 0) {
      console.warn("[analizar] fallback", { interprete, problemas: explicador.problemas, deliberacion: deliberacion.problemas });
    }
    return Response.json(resultado, {
      headers: {
        ...SIN_CACHE,
        "x-ubi-seguridad": "permitir",
        "x-ubi-guardian": guardian,
        "x-ubi-origen-perfil": interprete.origen,
        "x-ubi-origen-explicacion": explicador.origen,
        "x-ubi-origen-deliberacion": deliberacion.origen,
      },
    });
  } catch (e) {
    if (e instanceof BloqueoGuardian) {
      // El Guardián bloqueó: se descarta el perfil y nunca se sirve el plan B. Se registra el motivo, no el texto.
      console.warn("[analizar] bloqueado por el Guardián:", e.veredicto.veredicto);
      return respuestaBloqueo(e.veredicto, e.veredicto.veredicto);
    }
    console.error("[analizar] error en el pipeline", e);
    const caso = casoExacto(texto, casos);
    if (caso) return servirCaso(caso, "error");
    return Response.json({ error: "No se pudo completar el análisis." }, { status: 500, headers: SIN_CACHE });
  }
}

/**
 * 422 sin análisis. Con `falta_contexto` no es un bloqueo: UBI pregunta qué negocio es y la UI guarda
 * el mensaje en el historial para combinarlo con la respuesta (`pregunta` trae el texto y las sugerencias).
 */
export function respuestaBloqueo(veredicto: VeredictoSeguridad, origenGuardian?: string): Response {
  const pregunta = veredicto.veredicto === "falta_contexto";
  return Response.json(
    {
      error: mensajeSeguridad(veredicto),
      bloqueado: !pregunta,
      veredicto,
      ...(pregunta ? { pregunta: { mensaje: PREGUNTA_GIRO, sugerencias: SUGERENCIAS_GIRO } } : {}),
    },
    {
      status: 422,
      headers: {
        ...SIN_CACHE,
        "x-ubi-seguridad": veredicto.veredicto,
        ...(origenGuardian ? { "x-ubi-guardian": origenGuardian } : {}),
      },
    },
  );
}

function servirCaso(caso: CasoDemo, motivo: MotivoPlanB): Response {
  return Response.json(caso.resultado, {
    headers: {
      ...SIN_CACHE,
      "x-ubi-plan-b": motivo,
      "x-ubi-caso": caso.id,
      "x-ubi-origen-perfil": caso.origen.perfil,
      "x-ubi-origen-explicacion": caso.origen.explicacion,
      "x-ubi-origen-deliberacion": caso.origen.deliberacion ?? "sin-deliberacion",
    },
  });
}
