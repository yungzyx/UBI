import { expect, it, vi } from "vitest";
import { guardian } from "@/lib/agentes/guardian";
import { interpretar } from "@/lib/agentes/interprete";
import { explicar } from "@/lib/agentes/explicador";
import { deliberar } from "@/lib/agentes/deliberacion";
import { planificarTramites } from "@/lib/agentes/tramites";
import { cargarTablaTramites } from "@/lib/tramites";
import { CASOS_DEMO } from "@/lib/agentes/plan-b";
import type { PeticionLLM } from "@/lib/agentes/llm";
import { cuerpo, ejecutar, peticiones } from "../../scripts/velum/ubi-repro-inkling";

it("reconstruye los cinco mensajes con los agentes y el caso de UBI", async () => {
  const { texto, resultado } = CASOS_DEMO.find((c) => c.id === "restaurante-oficinas")!;
  const { perfil, top, zonas } = resultado;
  const zona = zonas.find((z) => z.id === top[0].zona)!;
  const capturas: Record<string, PeticionLLM> = {};
  function capturar(agente: string) {
    return { llm: { nombre: "prueba", async completar(p: PeticionLLM): Promise<string> {
      capturas[agente] = p;
      throw new Error("fin de la captura");
    } } };
  }
  const avisos = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await guardian(texto, capturar("guardian"));
    await interpretar(texto, capturar("interprete"));
    await explicar(resultado, capturar("explicador"));
    await deliberar(resultado, capturar("deliberacion"));
    await planificarTramites(
      { perfil, zona, normativa: top[0].normativa, tabla: cargarTablaTramites()! },
      capturar("tramites"),
    );
  } finally {
    avisos.mockRestore();
  }
  expect(Object.keys(capturas)).toHaveLength(5);
  expect(capturas).toEqual(peticiones);
});

const conexion = { url: "https://example.invalid/v1/chat/completions", clave: "prueba" };
const respuesta = (content: string, tokens?: number) => Response.json({
  choices: [{ message: { content }, finish_reason: tokens === 8192 ? "length" : "stop" }],
  usage: { completion_tokens: tokens },
});

it("omite el esfuerzo en el Intérprete y permite aislar el cambio en Deliberación", () => {
  expect(cuerpo("interprete")).not.toHaveProperty("reasoning_effort");
  expect(cuerpo("deliberacion").reasoning_effort).toBe("low");
  expect(cuerpo("deliberacion", false, true)).not.toHaveProperty("reasoning_effort");
  expect(cuerpo("explicador")).not.toHaveProperty("stream");
});

it("conserva los tokens de ambos intentos cuando la forma del JSON obliga a reintentar", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(respuesta("{}", 8192))
    .mockResolvedValueOnce(respuesta('{"intervenciones":[],"resumen":{"texto":"ok","citas":[]}}', 50));
  try {
    const intentos = await ejecutar("deliberacion", conexion);
    expect(intentos).toMatchObject([
      { intento: 1, estado: "json_invalido", completion_tokens: 8192, finish_reason: "length" },
      { intento: 2, estado: "estructura_ok", completion_tokens: 50, reasoning_tokens: null },
    ]);
    expect(fetchMock.mock.calls[1][1]?.body).toBe(JSON.stringify(cuerpo("deliberacion", true)));
  } finally {
    fetchMock.mockRestore();
  }
});

it("no reintenta contenido vacío, HTTP, timeout ni JSON malo del Guardián", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(respuesta("", 8192))
    .mockResolvedValueOnce(new Response("privado", { status: 429 }))
    .mockRejectedValueOnce(new DOMException("tiempo", "TimeoutError"))
    .mockResolvedValueOnce(respuesta("{"));
  try {
    expect(await ejecutar("deliberacion", conexion)).toMatchObject([{ estado: "vacio", completion_tokens: 8192 }]);
    expect(await ejecutar("explicador", conexion)).toMatchObject([{ estado: "error_http", http: 429 }]);
    expect(await ejecutar("tramites", conexion)).toMatchObject([{ estado: "timeout" }]);
    expect(await ejecutar("guardian", conexion)).toMatchObject([{ estado: "json_invalido" }]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  } finally {
    fetchMock.mockRestore();
  }
});
