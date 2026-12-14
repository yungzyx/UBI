#!/usr/bin/env node
/**
 * UBI × Velum · Node 24.2+ · mantener payloads/ junto a este archivo.
 * node ubi-repro-inkling.ts --dry-run --include-tramites
 * node ubi-repro-inkling.ts --inspect deliberacion
 * --live requiere LLM_BASE_URL y LLM_API_KEY. Solo envía el caso público.
 *
 * Entradas reconstruidas con los agentes de a0afc1c y el caso restaurante-oficinas.
 * Se repite una carga fija sin caché de aplicación, motor geográfico ni UI.
 * El segundo par usa el ranking guardado, independientemente de las respuestas del primero.
 */
import { parseArgs } from "node:util";
import guardian from "./payloads/guardian.json" with { type: "json" };
import interpreter from "./payloads/interpreter.json" with { type: "json" };
import explainer from "./payloads/explainer.json" with { type: "json" };
import deliberation from "./payloads/deliberation.json" with { type: "json" };
import permits from "./payloads/permits.json" with { type: "json" };

type Agente = "guardian" | "interprete" | "explicador" | "deliberacion" | "tramites";
type Peticion = {
  sistema: string;
  usuario: string;
  maxTokens: number;
  temperatura: number;
  timeoutMs?: number;
  esfuerzo?: "low";
};

const modelo = "inkling-2-mini";
const aviso =
  "IMPORTANTE: tu respuesta anterior no era un JSON válido con la forma pedida. " +
  "Responde SOLO con el objeto JSON, completo y bien cerrado, sin texto antes ni después.";

// Los fragmentos ya incluyen los espacios y saltos de línea del prompt original.
function mensajes({ system, user }: { system: string[]; user: object }) {
  return { sistema: system.join(""), usuario: JSON.stringify(user) };
}

export const peticiones: Record<Agente, Peticion> = {
  guardian: { ...mensajes(guardian), maxTokens: 1024, temperatura: 0, timeoutMs: 8_000, esfuerzo: "low" },
  interprete: { ...mensajes(interpreter), maxTokens: 4096, temperatura: 0 },
  explicador: { ...mensajes(explainer), maxTokens: 8192, temperatura: 0.2, timeoutMs: 45_000, esfuerzo: "low" },
  deliberacion: { ...mensajes(deliberation), maxTokens: 8192, temperatura: 0, timeoutMs: 45_000, esfuerzo: "low" },
  tramites: { ...mensajes(permits), maxTokens: 8192, temperatura: 0, timeoutMs: 45_000, esfuerzo: "low" },
};

export function cuerpo(agente: Agente, reintento = false, sinEsfuerzo = false) {
  const p = peticiones[agente];
  return {
    model: modelo,
    max_tokens: p.maxTokens,
    temperature: p.temperatura,
    ...(p.esfuerzo && !sinEsfuerzo ? { reasoning_effort: p.esfuerzo } : {}),
    messages: [
      { role: "system", content: reintento ? p.sistema + "\n" + aviso : p.sistema },
      { role: "user", content: p.usuario },
    ],
  };
}

// Comprueba la estructura necesaria para los reintentos. UBI además valida la evidencia.
function estructuraValida(agente: Agente, texto: string) {
  const limpio = texto.replace(/```(?:json)?/gi, "");
  try {
    const obj = JSON.parse(limpio.slice(limpio.indexOf("{"), limpio.lastIndexOf("}") + 1));
    const lista = (v: unknown, validar: (item: any) => boolean) => Array.isArray(v) && v.every(validar);
    const cadena = (v: unknown) => typeof v === "string";
    const citado = (v: any) => cadena(v?.texto) && lista(v.citas, cadena);
    switch (agente) {
      case "explicador": return lista(obj.porZona, x => cadena(x?.zona) && citado(x));
      case "deliberacion": return citado(obj.resumen) && lista(obj.intervenciones, x => cadena(x?.id) && citado(x));
      case "tramites":
        return lista(obj.condiciones, x => cadena(x?.id) && cadena(x.justificacion) && ["si", "no", "a_confirmar"].includes(x.estado))
          && (obj.explicaciones === undefined || lista(obj.explicaciones, x => cadena(x?.id) && cadena(x.texto)))
          && (obj.soluciones === undefined || lista(obj.soluciones, x => cadena(x?.id) && cadena(x.propuesta)))
          && (obj.consultaDOM == null || cadena(obj.consultaDOM));
      case "guardian": return cadena(obj.veredicto) && cadena(obj.motivo);
      case "interprete": return cadena(obj.giro) && cadena(obj.descripcionGiro) && Array.isArray(obj.publicoObjetivo)
        && obj.factores != null && typeof obj.factores === "object" && !Array.isArray(obj.factores);
    }
  } catch {
    return false;
  }
}

type Conexion = { url: string; clave: string };

async function intento(agente: Agente, conexion: Conexion, reintento: boolean, sinEsfuerzo: boolean) {
  const inicioUTC = new Date().toISOString();
  const t = performance.now();
  const body = JSON.stringify(cuerpo(agente, reintento, sinEsfuerzo));
  const fin = () => ({ agente, intento: reintento ? 2 : 1, inicioUTC, ms: Math.round(performance.now() - t),
    bytes: Buffer.byteLength(body) });
  let res: Response | undefined;
  try {
    res = await fetch(conexion.url, {
      method: "POST", redirect: "error",
      headers: { "content-type": "application/json", authorization: "Bearer " + conexion.clave },
      body, signal: AbortSignal.timeout(peticiones[agente].timeoutMs ?? 30_000),
    });
    const id = res.headers.get("x-request-id");
    const contenido = await res.text();
    if (!res.ok) return { ...fin(), http: res.status, id, estado: "error_http" };
    const json = JSON.parse(contenido);
    const opcion = json?.choices?.[0];
    const texto = typeof opcion?.message?.content === "string" ? opcion.message.content : "";
    const uso = json?.usage;
    return {
      ...fin(), http: res.status, id, respuestaId: json?.id ?? null,
      finish_reason: opcion?.finish_reason ?? null, caracteres: texto.length,
      prompt_tokens: uso?.prompt_tokens ?? null, completion_tokens: uso?.completion_tokens ?? null,
      reasoning_tokens: uso?.completion_tokens_details?.reasoning_tokens ?? null,
      total_tokens: uso?.total_tokens ?? null, cached_tokens: uso?.prompt_tokens_details?.cached_tokens ?? null,
      estado: !texto ? "vacio" : estructuraValida(agente, texto) ? "estructura_ok" : "json_invalido",
    };
  } catch (e) {
    const estado = e instanceof Error && e.name === "TimeoutError" ? "timeout"
      : e instanceof SyntaxError ? "respuesta_http_invalida" : "error_red";
    return { ...fin(), http: res?.status ?? null, estado };
  }
}

export async function ejecutar(agente: Agente, conexion: Conexion, sinEsfuerzo = false) {
  const primero = await intento(agente, conexion, false, sinEsfuerzo);
  // llm.ts lanza antes de validar si content está vacío. Solo JSON no vacío e inválido se reintenta.
  if (primero.estado !== "json_invalido" || agente === "guardian" || agente === "interprete") return [primero];
  return [primero, await intento(agente, conexion, true, sinEsfuerzo)];
}

async function main() {
  const { values: args } = parseArgs({ options: {
    "dry-run": { type: "boolean" }, "include-tramites": { type: "boolean" },
    inspect: { type: "string" }, live: { type: "boolean" }, concurrency: { type: "string", default: "1" },
    "solo-deliberacion": { type: "boolean" }, "default-effort": { type: "boolean" },
  } });
  const sinEsfuerzo = !!args["default-effort"];
  const solo = args["solo-deliberacion"];
  const n = Number(args.concurrency);
  if (!Number.isInteger(n) || n < 1 || n > 10) throw Error("Usa --concurrency de 1 a 10.");
  if (args.live && (args["dry-run"] || args.inspect !== undefined)) throw Error("Elige un solo modo.");
  if (sinEsfuerzo && !solo) throw Error("--default-effort requiere --solo-deliberacion.");
  if (solo && args["include-tramites"]) throw Error("Trámites requiere el flujo completo.");
  if (args.inspect !== undefined) {
    if (!Object.hasOwn(peticiones, args.inspect)) throw Error("Agente desconocido.");
    console.log(JSON.stringify(cuerpo(args.inspect as Agente, false, sinEsfuerzo), null, 2));
    return;
  }

  const tandas: Agente[][] = solo ? [["deliberacion"]] : [["interprete", "guardian"], ["deliberacion", "explicador"]];
  if (args["include-tramites"]) tandas.push(["tramites"]);
  if (!args.live) {
    console.log("UBI · " + modelo + " · restaurante-oficinas · SIN RED · " + n + " corrida(s)");
    console.table(tandas.flatMap((grupo, i) => grupo.map(agente => {
      const p = peticiones[agente];
      const body = cuerpo(agente, false, sinEsfuerzo);
      return { tanda: i + 1, agente, system: p.sistema.length, user: p.usuario.length,
        bytes: Buffer.byteLength(JSON.stringify(body)), max_tokens: p.maxTokens,
        temp: p.temperatura, esfuerzo: body.reasoning_effort ?? "omitido", timeout_s: (p.timeoutMs ?? 30000) / 1000 };
    })));
    console.log("system y user en caracteres. bytes del JSON. max_tokens es el límite. Aquí no se generan tokens.");
    return;
  }

  const clave = process.env.LLM_API_KEY?.trim();
  const base = process.env.LLM_BASE_URL?.trim();
  if (!clave || !base) throw Error("Para --live, define LLM_API_KEY y LLM_BASE_URL con la base autorizada, incluida /v1.");
  const url = new URL(base.replace(/\/$/, "") + "/chat/completions");
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw Error("Usa una base HTTPS sin credenciales ni parámetros.");
  await Promise.all(Array.from({ length: n }, async (_, index) => {
    const corrida = index + 1;
    const inicio = performance.now();
    const tandasMs: number[] = [];
    for (const grupo of tandas) {
      const t = performance.now();
      await Promise.all(grupo.map(async agente => {
        const registros = await ejecutar(agente, { url: url.href, clave }, sinEsfuerzo);
        for (const r of registros) console.log(JSON.stringify({ corrida, tanda: tandasMs.length + 1, modelo,
          esfuerzo: sinEsfuerzo ? null : peticiones[agente].esfuerzo ?? null, ...r }));
        if (registros.at(-1)?.estado !== "estructura_ok") process.exitCode = 1;
      }));
      tandasMs.push(Math.round(performance.now() - t));
    }
    console.log(JSON.stringify({ corrida, tandasMs, totalMs: Math.round(performance.now() - inicio) }));
  }));
}

if (import.meta.main) main().catch((error) => {
  console.error(error instanceof TypeError ? "Revisa la URL y los argumentos." : error.message);
  process.exitCode = 1;
});
