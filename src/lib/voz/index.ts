export const MODELO_STT = "scribe_v2";
export const IDIOMA_STT = "es";
export const URL_STT_ELEVENLABS = "https://api.elevenlabs.io/v1/speech-to-text";
export const TIMEOUT_STT_MS = 12_000;
export const DURACION_MAX_GRABACION_S = 30;
export const TAMANO_MIN_AUDIO_BYTES = 1_000;
export const TAMANO_MAX_AUDIO_BYTES = 8 * 1024 * 1024;

export const MIME_GRABACION_PREFERIDOS = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
] as const;

const EXTENSION_POR_TIPO: Record<string, string> = {
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "video/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};

export type CodigoErrorVoz =
  | "sin_audio"
  | "formato_no_soportado"
  | "audio_muy_corto"
  | "audio_muy_grande"
  | "sin_clave"
  | "timeout"
  | "error_proveedor"
  | "sin_texto";

export const MENSAJES_ERROR_VOZ: Record<CodigoErrorVoz, string> = {
  sin_audio: "No llegó audio. Vuelve a grabar o escribe tu objetivo.",
  formato_no_soportado: "Este navegador grabó en un formato que no podemos leer. Escribe tu objetivo.",
  audio_muy_corto: "La grabación fue muy corta. Mantén el micrófono un poco más.",
  audio_muy_grande: `La grabación es muy larga. Habla menos de ${DURACION_MAX_GRABACION_S} segundos.`,
  sin_clave: "La voz no está disponible ahora. Escribe tu objetivo en el chat.",
  timeout: "La transcripción tardó demasiado. Inténtalo de nuevo o escribe tu objetivo.",
  error_proveedor: "No pudimos transcribir el audio. Inténtalo de nuevo o escribe tu objetivo.",
  sin_texto: "No se entendió lo que dijiste. Inténtalo de nuevo más cerca del micrófono.",
};

export const ESTADO_HTTP_ERROR_VOZ: Record<CodigoErrorVoz, number> = {
  sin_audio: 400,
  formato_no_soportado: 415,
  audio_muy_corto: 400,
  audio_muy_grande: 413,
  sin_clave: 503,
  timeout: 504,
  error_proveedor: 502,
  sin_texto: 422,
};

export class ErrorVoz extends Error {
  readonly codigo: CodigoErrorVoz;

  constructor(codigo: CodigoErrorVoz, detalle?: string) {
    super(detalle ?? MENSAJES_ERROR_VOZ[codigo]);
    this.name = "ErrorVoz";
    this.codigo = codigo;
  }
}

export interface RespuestaVoz {
  texto: string;
  mock?: true;
}

export interface RespuestaErrorVoz {
  codigo: CodigoErrorVoz;
  error: string;
}

export function tipoBase(mime: string): string {
  return mime.split(";")[0].trim().toLowerCase();
}

export function extensionPara(mime: string): string | undefined {
  return EXTENSION_POR_TIPO[tipoBase(mime)];
}

export type ResultadoValidacion = { ok: true } | { ok: false; codigo: CodigoErrorVoz };

export function validarAudio(audio: { type: string; size: number } | null | undefined): ResultadoValidacion {
  if (!audio || audio.size === 0) return { ok: false, codigo: "sin_audio" };
  if (audio.type && !extensionPara(audio.type)) return { ok: false, codigo: "formato_no_soportado" };
  if (audio.size < TAMANO_MIN_AUDIO_BYTES) return { ok: false, codigo: "audio_muy_corto" };
  if (audio.size > TAMANO_MAX_AUDIO_BYTES) return { ok: false, codigo: "audio_muy_grande" };
  return { ok: true };
}

export function elegirMimeGrabacion(soporta: (mime: string) => boolean): string | undefined {
  return MIME_GRABACION_PREFERIDOS.find((mime) => soporta(mime));
}

export function armarFormularioSTT(audio: Blob): FormData {
  const extension = extensionPara(audio.type) ?? "webm";
  const formulario = new FormData();
  formulario.append("file", audio, `grabacion.${extension}`);
  formulario.append("model_id", MODELO_STT);
  formulario.append("language_code", IDIOMA_STT);
  formulario.append("tag_audio_events", "false");
  formulario.append("timestamps_granularity", "none");
  return formulario;
}

export function limpiarTranscripcion(texto: string): string {
  return texto
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extraerTexto(respuesta: unknown): string {
  const texto =
    respuesta && typeof respuesta === "object" && "text" in respuesta && typeof respuesta.text === "string"
      ? limpiarTranscripcion(respuesta.text)
      : "";
  if (!texto) throw new ErrorVoz("sin_texto");
  return texto;
}

export function esCodigoErrorVoz(valor: unknown): valor is CodigoErrorVoz {
  return typeof valor === "string" && valor in MENSAJES_ERROR_VOZ;
}
