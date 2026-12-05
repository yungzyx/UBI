import {
  ErrorVoz,
  TIMEOUT_STT_MS,
  URL_STT_ELEVENLABS,
  armarFormularioSTT,
  extraerTexto,
  type RespuestaVoz,
} from "./index";

export const TEXTO_MOCK_VOZ =
  "Quiero abrir un restaurante para familias jóvenes en Providencia, con un arriendo de hasta un millón y medio.";

export type ModoVoz = "elevenlabs" | "mock" | "no_disponible";

export function modoVoz(entorno: Record<string, string | undefined> = process.env): ModoVoz {
  if (entorno.VOZ_MODO === "mock") return "mock";
  return entorno.ELEVENLABS_API_KEY ? "elevenlabs" : "no_disponible";
}

export interface OpcionesTranscripcion {
  entorno?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export async function transcribir(audio: Blob, opciones: OpcionesTranscripcion = {}): Promise<RespuestaVoz> {
  const entorno = opciones.entorno ?? process.env;
  const modo = modoVoz(entorno);
  if (modo === "mock") return { texto: TEXTO_MOCK_VOZ, mock: true };
  if (modo === "no_disponible") throw new ErrorVoz("sin_clave");

  const hacerFetch = opciones.fetch ?? fetch;
  let respuesta: Response;
  try {
    respuesta = await hacerFetch(URL_STT_ELEVENLABS, {
      method: "POST",
      headers: { "xi-api-key": entorno.ELEVENLABS_API_KEY as string },
      body: armarFormularioSTT(audio),
      signal: AbortSignal.timeout(opciones.timeoutMs ?? TIMEOUT_STT_MS),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new ErrorVoz("timeout");
    }
    throw new ErrorVoz("error_proveedor", `ElevenLabs no respondió: ${String(error)}`);
  }

  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => "");
    if (respuesta.status === 401) throw new ErrorVoz("sin_clave", `ElevenLabs rechazó la clave: ${detalle.slice(0, 200)}`);
    throw new ErrorVoz("error_proveedor", `ElevenLabs respondió ${respuesta.status}: ${detalle.slice(0, 200)}`);
  }

  return { texto: extraerTexto(await respuesta.json().catch(() => null)) };
}
