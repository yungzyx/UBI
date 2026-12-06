import { describe, expect, it } from "vitest";
import { interpretar } from "@/lib/agentes/interprete";
import { crearLLM, type LLM } from "@/lib/agentes/llm";

/** LLM falso que cambia de respuesta en cada llamada, como un modelo de razonamiento. */
function llmVariable(): LLM & { llamadas: number } {
  const llm = {
    llamadas: 0,
    async completar() {
      llm.llamadas++;
      const pesoDemanda = llm.llamadas === 1 ? 0.7 : 0.2;
      return JSON.stringify({
        giro: "zapateria",
        descripcionGiro: "tienda de zapatos",
        publicoObjetivo: [],
        factores: { demanda: { peso: pesoDemanda }, costo: { peso: 1 - pesoDemanda } },
      });
    },
  };
  return llm as unknown as LLM & { llamadas: number };
}

describe("el mismo prompt da el mismo perfil", () => {
  it("la segunda vez reutiliza la respuesta del LLM, aunque el modelo hubiera cambiado de idea", async () => {
    const llm = llmVariable();
    const a = await interpretar("Quiero abrir una tienda de zapatos", { llm });
    const b = await interpretar("  quiero abrir una tienda de zapatos ", { llm });
    expect(a.origen).toBe("llm");
    expect(llm.llamadas).toBe(1);
    expect(b.perfil.pesos).toEqual(a.perfil.pesos);
  });

  it("un texto distinto o con historial sí vuelve a preguntar", async () => {
    const llm = llmVariable();
    await interpretar("Quiero abrir una tienda de zapatos", { llm });
    await interpretar("Quiero abrir una tienda de zapatos", { llm, historial: ["en Ñuñoa"] });
    await interpretar("Quiero abrir una botillería", { llm });
    expect(llm.llamadas).toBe(3);
  });

  it("crearLLM entrega la misma instancia con la misma configuración (la caché sobrevive entre requests)", () => {
    const env = { LLM_API_KEY: "k", LLM_PROVIDER: "openai", LLM_MODEL: "m" };
    expect(crearLLM(env)).toBe(crearLLM({ ...env }));
    expect(crearLLM(env)).not.toBe(crearLLM({ ...env, LLM_MODEL: "otro" }));
  });
});
