import type { LLM, PeticionLLM } from "@/lib/agentes/llm";

export interface LLMFalso extends LLM {
  llamadas: PeticionLLM[];
}

export function llmFalso(respuesta: string | ((p: PeticionLLM) => string | Promise<string>)): LLMFalso {
  const llamadas: PeticionLLM[] = [];
  return {
    nombre: "falso",
    llamadas,
    async completar(p) {
      llamadas.push(p);
      return typeof respuesta === "function" ? respuesta(p) : respuesta;
    },
  };
}

export function llmQueFalla(error: Error): LLMFalso {
  return llmFalso(() => {
    throw error;
  });
}
