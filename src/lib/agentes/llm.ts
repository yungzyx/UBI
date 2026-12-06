export type ProveedorLLM = "anthropic" | "openai";

export const PROVEEDOR_POR_DEFECTO: ProveedorLLM = "openai";

const MODELO_POR_DEFECTO: Record<ProveedorLLM, string> = {
  anthropic: "claude-sonnet-4-5",
  openai: "inkling-2-mini",
};

const TIMEOUT_POR_DEFECTO_MS = 30_000;
const BASE_URL_OPENAI_POR_DEFECTO = "https://inkling.velum.sh/v1";

export interface PeticionLLM {
  sistema: string;
  usuario: string;
  maxTokens?: number;
  temperatura?: number;
  timeoutMs?: number;
}

export interface LLM {
  nombre: string;
  completar(peticion: PeticionLLM): Promise<string>;
}

export class ErrorLLM extends Error {
  constructor(
    message: string,
    readonly tipo: "red" | "respuesta" | "json",
  ) {
    super(message);
    this.name = "ErrorLLM";
  }
}

type Env = Record<string, string | undefined>;

export function crearLLM(env: Env = process.env): LLM | null {
  const apiKey = env.LLM_API_KEY?.trim();
  if (!apiKey) return null;
  const proveedor = (env.LLM_PROVIDER?.trim() || PROVEEDOR_POR_DEFECTO) as ProveedorLLM;
  const modelo = env.LLM_MODEL?.trim() || MODELO_POR_DEFECTO[proveedor];
  const baseUrl = env.LLM_BASE_URL?.trim() || undefined;
  const timeoutMs = Number(env.LLM_TIMEOUT_MS) || TIMEOUT_POR_DEFECTO_MS;
  if (proveedor === "anthropic") return crearAnthropic(apiKey, modelo, timeoutMs, baseUrl);
  if (proveedor === "openai") return crearOpenAI(apiKey, modelo, timeoutMs, baseUrl);
  throw new Error(`LLM_PROVIDER desconocido: ${proveedor}`);
}

function crearAnthropic(apiKey: string, modelo: string, timeoutMs: number, baseUrl?: string): LLM {
  const url = `${baseUrl?.replace(/\/$/, "") || "https://api.anthropic.com"}/v1/messages`;
  return {
    nombre: `anthropic:${modelo}`,
    async completar(p) {
      const json = await postJSON(
        url,
        { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        {
          model: modelo,
          max_tokens: p.maxTokens ?? 4096,
          temperature: p.temperatura ?? 0,
          system: p.sistema,
          messages: [{ role: "user", content: p.usuario }],
        },
        p.timeoutMs ?? timeoutMs,
      );
      const bloques = (json as { content?: { type: string; text?: string }[] }).content ?? [];
      const texto = bloques
        .filter((b) => b.type === "text")
        .map((b) => b.text ?? "")
        .join("");
      if (!texto) throw new ErrorLLM("Respuesta de Anthropic sin texto", "respuesta");
      return texto;
    },
  };
}

function crearOpenAI(apiKey: string, modelo: string, timeoutMs: number, baseUrl?: string): LLM {
  const url = `${baseUrl?.replace(/\/$/, "") || BASE_URL_OPENAI_POR_DEFECTO}/chat/completions`;
  return {
    nombre: `openai:${modelo}`,
    async completar(p) {
      const json = await postJSON(
        url,
        { authorization: `Bearer ${apiKey}` },
        {
          model: modelo,
          max_tokens: p.maxTokens ?? 4096,
          temperature: p.temperatura ?? 0,
          messages: [
            { role: "system", content: p.sistema },
            { role: "user", content: p.usuario },
          ],
        },
        p.timeoutMs ?? timeoutMs,
      );
      const texto = (json as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message
        ?.content;
      if (!texto) throw new ErrorLLM("Respuesta de OpenAI sin texto", "respuesta");
      return texto;
    },
  };
}

async function postJSON(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new ErrorLLM(`Fallo de red con el LLM: ${(e as Error).message}`, "red");
  }
  if (!res.ok) {
    const detalle = (await res.text().catch(() => "")).slice(0, 300);
    throw new ErrorLLM(`El LLM respondió ${res.status}: ${detalle}`, "respuesta");
  }
  return res.json();
}

export function extraerJSON(texto: string): unknown {
  const sinCercas = texto.replace(/```(?:json)?/gi, "");
  const inicio = sinCercas.indexOf("{");
  const fin = sinCercas.lastIndexOf("}");
  if (inicio === -1 || fin <= inicio) throw new ErrorLLM("La respuesta del LLM no trae JSON", "json");
  try {
    return JSON.parse(sinCercas.slice(inicio, fin + 1));
  } catch (e) {
    throw new ErrorLLM(`JSON inválido del LLM: ${(e as Error).message}`, "json");
  }
}
