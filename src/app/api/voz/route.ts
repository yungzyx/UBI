import { ESTADO_HTTP_ERROR_VOZ, ErrorVoz, MENSAJES_ERROR_VOZ, validarAudio, type RespuestaErrorVoz } from "@/lib/voz";
import { modoVoz, transcribir } from "@/lib/voz/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function responderError(error: ErrorVoz) {
  const cuerpo: RespuestaErrorVoz = { codigo: error.codigo, error: MENSAJES_ERROR_VOZ[error.codigo] };
  return Response.json(cuerpo, { status: ESTADO_HTTP_ERROR_VOZ[error.codigo] });
}

export async function GET() {
  const modo = modoVoz();
  return Response.json({ disponible: modo !== "no_disponible", modo });
}

export async function POST(request: Request) {
  let audio: FormDataEntryValue | null = null;
  try {
    audio = (await request.formData()).get("audio");
  } catch {
    return responderError(new ErrorVoz("sin_audio"));
  }
  if (!(audio instanceof Blob)) return responderError(new ErrorVoz("sin_audio"));

  const validacion = validarAudio(audio);
  if (!validacion.ok) return responderError(new ErrorVoz(validacion.codigo));

  try {
    return Response.json(await transcribir(audio));
  } catch (error) {
    const errorVoz = error instanceof ErrorVoz ? error : new ErrorVoz("error_proveedor", String(error));
    console.error(`[api/voz] ${errorVoz.codigo}: ${errorVoz.message}`);
    return responderError(errorVoz);
  }
}
