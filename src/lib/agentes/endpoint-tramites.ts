import { z } from "zod";
import { evaluarNormativa, tablasUsos } from "@/lib/normativa";
import { COMUNAS_UBI, comunaDeZona } from "@/lib/comunas";
import { tablaParaComuna, type TablaTramites } from "@/lib/tramites";
import type { Aviso, Perfil, Zona } from "@/lib/types";
import type { LLM } from "./llm";
import { MENSAJE_BLOQUEO, normalizarEntrada, revisarEntrada } from "./seguridad";
import { planificarTramites } from "./tramites";

/**
 * POST /api/tramites { perfil, zona, avisoId?, alternativas? } → PlanTramites (AGENTS.md §4, T2).
 * Endpoint aparte de /api/analizar para no sumar latencia ni riesgo al camino principal.
 */
export interface DependenciasTramites {
  llm: LLM | null;
  obtenerZonas: () => Zona[];
  obtenerTabla: () => TablaTramites | undefined;
  obtenerAvisos?: () => Aviso[];
  /** Busca un aviso por id (incluye los locales de ejemplo, que no están en ninguna lista). */
  obtenerAviso?: (id: string) => Aviso | undefined;
}

const texto = (max: number) => z.string().trim().min(1).max(max);

const PerfilSchema = z.looseObject({
  giro: texto(200),
  descripcionGiro: texto(500),
  textoOriginal: texto(2000),
  publicoObjetivo: z.array(z.string().max(100)).max(20).optional(),
  presupuestoArriendoMensualCLP: z.number().positive().optional(),
  superficieMinM2: z.number().positive().optional(),
  pesos: z.record(z.string(), z.number()).optional(),
  factores: z.looseObject({ giroNormativa: z.string().max(100).optional() }).optional(),
});

const CuerpoSchema = z.object({
  perfil: PerfilSchema,
  zona: texto(100),
  avisoId: texto(100).optional(),
  alternativas: z.array(z.object({ id: texto(100), nombre: texto(200).optional() })).max(10).optional(),
});

const SIN_CACHE = { "cache-control": "no-store" };

function error(status: number, mensaje: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return Response.json({ error: mensaje, ...extra }, { status, headers: { ...SIN_CACHE, ...headers } });
}

export async function atenderTramites(req: Request, deps: DependenciasTramites): Promise<Response> {
  const cuerpo = CuerpoSchema.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) {
    return error(400, "Se espera un JSON { perfil, zona, avisoId? } con el perfil del análisis y el id de una zona.");
  }
  const { zona: idZona, avisoId, alternativas } = cuerpo.data;

  // El perfil vuelve desde el navegador: su texto se revisa de nuevo (inyección de segundo orden).
  const textoOriginal = normalizarEntrada(cuerpo.data.perfil.textoOriginal);
  for (const t of [textoOriginal, cuerpo.data.perfil.descripcionGiro]) {
    const veredicto = revisarEntrada(t);
    if (veredicto.veredicto !== "permitir") {
      console.warn("[tramites] bloqueado por seguridad:", veredicto.motivo);
      return error(422, MENSAJE_BLOQUEO, { bloqueado: true, veredicto }, { "x-ubi-seguridad": veredicto.veredicto });
    }
  }

  const tablaBase = deps.obtenerTabla();
  if (!tablaBase) return error(503, "La tabla de trámites todavía no está disponible.");

  const zona = deps.obtenerZonas().find((z) => z.id === idZona);
  if (!zona) return error(400, `La zona ${idZona} no existe.`);
  // La guía está verificada para una comuna; en las demás, los trámites municipales van en su versión general.
  const comunaZona = comunaDeZona(zona.id);
  const tabla = tablaParaComuna(tablaBase, COMUNAS_UBI[comunaZona].nombre);

  let aviso: Aviso | undefined;
  if (avisoId) {
    aviso = deps.obtenerAviso?.(avisoId) ?? deps.obtenerAvisos?.().find((a) => a.id === avisoId);
    if (!aviso) return error(400, `El aviso ${avisoId} no existe.`);
  }

  // Solo se acepta un giroNormativa que exista en la tabla de usos; si no, la normativa queda «ambiguo».
  const giroNormativa = cuerpo.data.perfil.factores?.giroNormativa;
  const perfil = {
    ...cuerpo.data.perfil,
    textoOriginal,
    publicoObjetivo: cuerpo.data.perfil.publicoObjetivo ?? [],
    factores: {
      parametros: {},
      justificacion: {},
      origen: "llm",
      ...(giroNormativa && tablasUsos[comunaZona].giros.some((g) => g.codigo === giroNormativa) ? { giroNormativa } : {}),
    },
  } as unknown as Perfil;

  try {
    const [normativa] = evaluarNormativa(perfil, [zona]);
    const { plan, problemas } = await planificarTramites(
      { perfil, zona, normativa, tabla, aviso, alternativas: alternativas?.filter((a) => a.id !== zona.id) },
      { llm: deps.llm },
    );
    if (problemas.length > 0) console.warn("[tramites] respaldo", problemas);
    return Response.json(plan, { headers: { ...SIN_CACHE, "x-ubi-seguridad": "permitir", "x-ubi-origen-tramites": plan.origen } });
  } catch (e) {
    console.error("[tramites] error", e);
    return error(500, "No se pudo armar el plan de trámites.");
  }
}
