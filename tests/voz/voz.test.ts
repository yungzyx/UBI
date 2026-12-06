import { describe, expect, it, vi } from "vitest";
import {
  ErrorVoz,
  IDIOMA_STT,
  MODELO_STT,
  TAMANO_MAX_AUDIO_BYTES,
  URL_STT_ELEVENLABS,
  armarFormularioSTT,
  elegirMimeGrabacion,
  extraerTexto,
  validarAudio,
} from "@/lib/voz";
import { TEXTO_MOCK_VOZ, modoVoz, transcribir } from "@/lib/voz/servidor";

const audioDe = (bytes: number, type = "audio/webm;codecs=opus") => new Blob([new Uint8Array(bytes)], { type });

describe("validarAudio", () => {
  it("acepta webm/opus de Chrome y mp4 de Safari", () => {
    expect(validarAudio(audioDe(5_000))).toEqual({ ok: true });
    expect(validarAudio(audioDe(5_000, "audio/mp4"))).toEqual({ ok: true });
  });

  it("rechaza audio vacío, corto, grande o en formato desconocido", () => {
    expect(validarAudio(null)).toEqual({ ok: false, codigo: "sin_audio" });
    expect(validarAudio(audioDe(0))).toEqual({ ok: false, codigo: "sin_audio" });
    expect(validarAudio(audioDe(200))).toEqual({ ok: false, codigo: "audio_muy_corto" });
    expect(validarAudio({ type: "audio/webm", size: TAMANO_MAX_AUDIO_BYTES + 1 })).toEqual({
      ok: false,
      codigo: "audio_muy_grande",
    });
    expect(validarAudio(audioDe(5_000, "text/plain"))).toEqual({ ok: false, codigo: "formato_no_soportado" });
  });
});

describe("elegirMimeGrabacion", () => {
  it("prefiere webm/opus y cae a mp4 en Safari", () => {
    expect(elegirMimeGrabacion(() => true)).toBe("audio/webm;codecs=opus");
    expect(elegirMimeGrabacion((mime) => mime === "audio/mp4")).toBe("audio/mp4");
    expect(elegirMimeGrabacion(() => false)).toBeUndefined();
  });
});

describe("armarFormularioSTT", () => {
  it("arma el multipart de Scribe en español con extensión según el tipo", () => {
    const formulario = armarFormularioSTT(audioDe(5_000, "audio/mp4"));
    expect(formulario.get("model_id")).toBe(MODELO_STT);
    expect(formulario.get("language_code")).toBe(IDIOMA_STT);
    expect((formulario.get("file") as File).name).toBe("grabacion.m4a");
  });
});

describe("extraerTexto", () => {
  it("limpia eventos de audio y espacios", () => {
    expect(extraerTexto({ text: " (risas) Quiero abrir   un restaurante " })).toBe("Quiero abrir un restaurante");
  });

  it("falla con sin_texto si no hay transcripción", () => {
    expect(() => extraerTexto({ text: "  " })).toThrowError(ErrorVoz);
    expect(() => extraerTexto(null)).toThrowError(ErrorVoz);
  });
});

describe("transcribir", () => {
  it("sin clave queda no disponible y con VOZ_MODO=mock devuelve el texto de prueba", async () => {
    expect(modoVoz({})).toBe("no_disponible");
    await expect(transcribir(audioDe(5_000), { entorno: {} })).rejects.toMatchObject({ codigo: "sin_clave" });
    await expect(transcribir(audioDe(5_000), { entorno: { VOZ_MODO: "mock" } })).resolves.toEqual({
      texto: TEXTO_MOCK_VOZ,
      mock: true,
    });
  });

  it("llama a ElevenLabs con la clave en el header y devuelve el texto", async () => {
    const fetchFalso = vi.fn(async () => Response.json({ text: "Hola Providencia" }));
    const resultado = await transcribir(audioDe(5_000), {
      entorno: { ELEVENLABS_API_KEY: "clave" },
      fetch: fetchFalso as unknown as typeof fetch,
    });
    expect(resultado).toEqual({ texto: "Hola Providencia" });
    expect(fetchFalso).toHaveBeenCalledWith(
      URL_STT_ELEVENLABS,
      expect.objectContaining({ method: "POST", headers: { "xi-api-key": "clave" } }),
    );
  });

  it("traduce errores del proveedor y timeouts", async () => {
    const entorno = { ELEVENLABS_API_KEY: "clave" };
    const conError = async () => new Response("boom", { status: 500 });
    await expect(
      transcribir(audioDe(5_000), { entorno, fetch: conError as unknown as typeof fetch }),
    ).rejects.toMatchObject({ codigo: "error_proveedor" });

    const lento = (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_, rechazar) => init?.signal?.addEventListener("abort", () => rechazar(init.signal?.reason)));
    await expect(
      transcribir(audioDe(5_000), { entorno, fetch: lento as unknown as typeof fetch, timeoutMs: 20 }),
    ).rejects.toMatchObject({ codigo: "timeout" });
  });
});
