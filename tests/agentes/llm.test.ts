import { afterEach, describe, expect, it, vi } from "vitest";
import { crearLLM } from "@/lib/agentes/llm";

function fetchOpenAI() {
  const fetchFalso = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ choices: [{ message: { content: "hola" } }] }),
  );
  vi.stubGlobal("fetch", fetchFalso);
  return fetchFalso;
}

describe("crearLLM", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sin LLM_API_KEY no crea cliente", () => {
    expect(crearLLM({ LLM_BASE_URL: "https://llm.example/v1" })).toBeNull();
  });

  it("el cliente OpenAI usa LLM_BASE_URL y LLM_MODEL", async () => {
    const fetchFalso = fetchOpenAI();
    const llm = crearLLM({
      LLM_API_KEY: "clave-de-prueba",
      LLM_PROVIDER: "openai",
      LLM_BASE_URL: "https://llm.example/v1/",
      LLM_MODEL: "modelo-x",
    });
    expect(await llm!.completar({ sistema: "s", usuario: "u" })).toBe("hola");
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe("https://llm.example/v1/chat/completions");
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: "modelo-x",
      messages: [
        { role: "system", content: "s" },
        { role: "user", content: "u" },
      ],
    });
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer clave-de-prueba");
  });

  it("con LLM_MODEL y LLM_BASE_URL vacíos usa Inkling 2 Mini, y OpenAI-compatible es el proveedor por defecto", async () => {
    const fetchFalso = fetchOpenAI();
    const llm = crearLLM({ LLM_API_KEY: "clave-de-prueba", LLM_MODEL: " ", LLM_BASE_URL: "" });
    await llm!.completar({ sistema: "s", usuario: "u" });
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe("https://inkling.velum.sh/v1/chat/completions");
    expect(JSON.parse(String(init.body))).toMatchObject({ model: "inkling-2-mini", max_tokens: 4096 });
    expect(llm!.nombre).toBe("openai:inkling-2-mini");
  });
});
