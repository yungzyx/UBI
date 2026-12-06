import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { completarJSON, crearLLM, ErrorLLM } from "@/lib/agentes/llm";
import { llmFalso, llmQueFalla } from "./llm-falso";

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

  it("con la configuración de .env.example llama a Inkling 2 Mini", async () => {
    const fetchFalso = fetchOpenAI();
    const llm = crearLLM({
      LLM_API_KEY: "rk_live_prueba",
      LLM_PROVIDER: "openai",
      LLM_BASE_URL: "https://inkling.velum.sh/v1",
      LLM_MODEL: "inkling-2-mini",
    });
    await llm!.completar({ sistema: "s", usuario: "u" });
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe("https://inkling.velum.sh/v1/chat/completions");
    expect(JSON.parse(String(init.body)).model).toBe("inkling-2-mini");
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

  it("con LLM_MODEL y LLM_BASE_URL vacíos usa los defaults de OpenAI, y OpenAI-compatible es el proveedor por defecto", async () => {
    const fetchFalso = fetchOpenAI();
    const llm = crearLLM({ LLM_API_KEY: "clave-de-prueba", LLM_MODEL: " ", LLM_BASE_URL: "" });
    await llm!.completar({ sistema: "s", usuario: "u" });
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(JSON.parse(String(init.body))).toMatchObject({ model: "gpt-4o-mini", max_tokens: 4096 });
    expect(llm!.nombre).toBe("openai:gpt-4o-mini");
  });
});

describe("completarJSON", () => {
  const schema = z.object({ ok: z.boolean() });

  it("reintenta una vez si el JSON viene mal y avisa al modelo", async () => {
    const respuestas = ['{"ok": tr', '{"ok": true}'];
    const llm = llmFalso(() => respuestas.shift()!);
    await expect(completarJSON(llm, { sistema: "S", usuario: "U" }, schema)).resolves.toEqual({ ok: true });
    expect(llm.llamadas).toHaveLength(2);
    expect(llm.llamadas[1].sistema).toMatch(/^S\n.*JSON válido/);
    expect(llm.llamadas[1].usuario).toBe("U");
  });

  it("reintenta si el JSON no cumple el esquema y se rinde tras el segundo intento", async () => {
    const llm = llmFalso('{"ok": "si"}');
    await expect(completarJSON(llm, { sistema: "S", usuario: "U" }, schema)).rejects.toThrow();
    expect(llm.llamadas).toHaveLength(2);
  });

  it("no reintenta errores de red", async () => {
    const llm = llmQueFalla(new ErrorLLM("timeout", "red"));
    await expect(completarJSON(llm, { sistema: "S", usuario: "U" }, schema)).rejects.toThrow("timeout");
    expect(llm.llamadas).toHaveLength(1);
  });
});

describe("esfuerzo de razonamiento", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["inkling-2-mini", "low"],
    ["gpt-4o-mini", undefined],
  ])("con %s envía reasoning_effort = %s", async (modelo, esperado) => {
    const fetchFalso = fetchOpenAI();
    const llm = crearLLM({ LLM_API_KEY: "k", LLM_PROVIDER: "openai", LLM_MODEL: modelo });
    await llm!.completar({ sistema: "s", usuario: "u", esfuerzo: "low" });
    expect(JSON.parse(String(fetchFalso.mock.calls[0][1].body)).reasoning_effort).toBe(esperado);
  });
});
