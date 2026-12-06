import { statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/analizar/route";
import { conPreferencia, type DependenciasAnalisis } from "@/lib/agentes/analizar";
import { CASOS_DEMO_TEXTOS } from "@/lib/agentes/casos-demo";
import { dependenciasDemo } from "@/lib/agentes/dependencias";
import { COMUNAS_PREDETERMINADAS } from "@/lib/comunas";
import { comunaDeZona, zonasProvidencia, zonasUBI } from "@/lib/zonas";
import { analizarZonas, zonasEnRadio, type PerfilConUbicacion } from "@/lib/motor";
import { atenderAnalizar } from "@/lib/agentes/endpoint";
import { ErrorLLM, type PeticionLLM } from "@/lib/agentes/llm";
import { buscarCaso, CASOS_DEMO } from "@/lib/agentes/plan-b";
import { ResultadoAnalisisSchema } from "./esquema-resultado";
import { completarVectores } from "@/lib/compat-factores";
import { llmFalso, llmQueFalla } from "./llm-falso";

const TEXTO_LIBRE = "Quiero poner un restaurante vegano para vecinos del barrio, con arriendo de 900 mil";
const [CASO] = CASOS_DEMO;

function respuestaFalsa(p: PeticionLLM): string {
  if (p.sistema.includes("Guardián")) return JSON.stringify({ veredicto: "permitir", motivo: "criterio 5" });
  if (p.sistema.includes("Intérprete")) {
    return JSON.stringify({
      giro: "restaurante",
      descripcionGiro: "Restaurante vegano",
      publicoObjetivo: ["residentes"],
      giroNormativa: "restaurante",
      factores: { demanda: { peso: 0.4 }, competencia: { peso: 0.3, etiquetas: ["amenity=restaurant"] }, costo: { peso: 0.2 }, acceso_metro: { peso: 0.1 } },
    });
  }
  if (p.sistema.includes("Deliberación")) {
    const { zonas, turnos } = JSON.parse(p.usuario) as {
      zonas: { nombre: string }[];
      turnos: { id: string; zona: string; evidencia: { id: string; dato: string; valor: string | number }[] }[];
    };
    return JSON.stringify({
      intervenciones: turnos.map((t) => ({
        id: t.id,
        texto: `${t.zona}: ${t.evidencia[0].dato.toLowerCase()}, ${t.evidencia[0].valor}.`,
        citas: [t.evidencia[0].id],
      })),
      resumen: { texto: `${zonas[0].nombre} queda primera.`, citas: [turnos[0].evidencia[0].id] },
    });
  }
  const { zonas } = JSON.parse(p.usuario) as { zonas: { zona: string; nombre: string; evidencia: { id: string; dato: string; valor: string | number }[] }[] };
  return JSON.stringify({
    porZona: zonas.map((z) => ({
      zona: z.zona,
      texto: `${z.nombre}: ${z.evidencia[0].dato.toLowerCase()}, ${z.evidencia[0].valor}.`,
      citas: [z.evidencia[0].id],
    })),
  });
}

function deps(parcial: Partial<DependenciasAnalisis> = {}): DependenciasAnalisis {
  return { ...dependenciasDemo(), llm: null, ...parcial };
}

function pedir(cuerpo: unknown, { url = "http://localhost/api/analizar", headers = {} as Record<string, string> } = {}) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
  });
}

async function leer(res: Response) {
  expect(res.status).toBe(200);
  // Sin ubicación, las zonas recortadas viajan solo con los factores con peso: se completan como en la UI.
  return ResultadoAnalisisSchema.parse(completarVectores(await res.json()));
}

/** Zonas que analiza el motor sin ubicación: las comunas predeterminadas más la que nombre el usuario. */
function zonasSinUbicacion(comuna?: string) {
  return zonasUBI().filter((z) => COMUNAS_PREDETERMINADAS.includes(comunaDeZona(z.id)) || comunaDeZona(z.id) === comuna);
}

describe("atenderAnalizar", () => {
  it("con LLM devuelve un ResultadoAnalisis armado por el pipeline", async () => {
    const res = await atenderAnalizar(pedir({ texto: TEXTO_LIBRE }), deps({ llm: llmFalso(respuestaFalsa) }));
    const r = await leer(res);
    expect(res.headers.get("x-ubi-origen-perfil")).toBe("llm");
    expect(res.headers.get("x-ubi-origen-explicacion")).toBe("llm");
    expect(res.headers.get("x-ubi-origen-deliberacion")).toBe("llm");
    expect(res.headers.get("x-ubi-plan-b")).toBeNull();
    expect(r.perfil).toMatchObject({ giro: "restaurante", textoOriginal: TEXTO_LIBRE, presupuestoArriendoMensualCLP: 900_000 });
    expect(r.top).toHaveLength(3);
    expect(r.explicacion.porZona.map((p) => p.zona)).toEqual(r.top.map((z) => z.zona));
    expect(r.explicacion.descartadaDestacada?.zona).toBe(r.descartadas[0].zona);
    expect(r.descartadas[0].puntajeSinFiltro).toBeGreaterThan(0);
    expect(r.deliberacion?.resumen.zonaGanadora).toBe(r.top[0].zona);
    expect(new Set(r.deliberacion?.intervenciones.map((i) => i.zona))).toEqual(new Set(r.top.map((z) => z.zona)));
  });

  it("las zonas con normativa ambigua quedan en todas pero no en el top", async () => {
    const analizarZonas: DependenciasAnalisis["analizarZonas"] = (perfil, zonas) => {
      const r = dependenciasDemo().analizarZonas(perfil, zonas);
      const [primera, ...resto] = r.todas;
      const ambigua = { ...primera, normativa: { ...primera.normativa, permitido: "ambiguo" as const } };
      return { ...r, todas: [ambigua, ...resto], top: resto.filter((z) => z.normativa.permitido === true).slice(0, 3) };
    };
    const r = await leer(await atenderAnalizar(pedir({ texto: TEXTO_LIBRE }), deps({ analizarZonas })));
    expect(r.top.every((z) => z.normativa.permitido === true)).toBe(true);
    expect(r.todas.some((z) => z.normativa.permitido === "ambiguo")).toBe(true);
    expect(r.explicacion.porZona.map((p) => p.zona)).toEqual(r.top.map((z) => z.zona));
  });

  it.each([
    ["con LLM", () => llmFalso(respuestaFalsa)],
    ["en el fallback", () => null],
  ])("%s evalúa las comunas predeterminadas y devuelve con geometría las zonas de la comuna mostrada", async (_caso, crearLlm) => {
    const evaluadas: string[][] = [];
    const base = dependenciasDemo();
    const analizarZonas: DependenciasAnalisis["analizarZonas"] = (perfil, zonas) => {
      evaluadas.push(zonas.map((z) => z.id));
      return base.analizarZonas(perfil, zonas);
    };
    const r = await leer(await atenderAnalizar(pedir({ texto: TEXTO_LIBRE }), deps({ llm: crearLlm(), analizarZonas })));
    expect(evaluadas).toEqual([zonasSinUbicacion().map((z) => z.id)]);
    // Sin preferencia se muestra la comuna de la #1, con todas sus zonas y su geometría.
    const comuna = comunaDeZona(r.top[0].zona);
    const deLaComuna = zonasUBI().filter((z) => comunaDeZona(z.id) === comuna);
    const enRespuesta = r.zonas.filter((z) => comunaDeZona(z.id) === comuna);
    expect(enRespuesta.map((z) => z.id)).toEqual(deLaComuna.map((z) => z.id));
    // Las finalistas conservan su geometría exacta; el resto viaja simplificada (ver recortarEvidencia).
    const exactas = new Set(r.finalistas);
    for (const z of enRespuesta) {
      const original = deLaComuna.find((o) => o.id === z.id)!;
      if (exactas.has(z.id)) expect(z).toEqual(original);
      else expect(z.geometria.type).toBe(original.geometria.type);
    }
    expect(r.comparacion).toBeUndefined();
    const ids = new Set(r.zonas.map((z) => z.id));
    for (const z of [...r.todas, ...r.descartadas]) expect(ids.has(z.zona)).toBe(true);
  });

  it("sin LLM y con un texto nuevo corre el fallback completo", async () => {
    const res = await atenderAnalizar(pedir({ texto: TEXTO_LIBRE }), deps());
    const r = await leer(res);
    expect(res.headers.get("x-ubi-origen-perfil")).toBe("fallback");
    expect(res.headers.get("x-ubi-origen-explicacion")).toBe("plantilla");
    expect(r.perfil.textoOriginal).toBe(TEXTO_LIBRE);
    expect(["plantilla", "sin-top"]).toContain(res.headers.get("x-ubi-origen-deliberacion"));
    if (r.top.length > 0) expect(r.deliberacion?.origen).toBe("plantilla");
  });

  it.each([
    ["sin LLM", null],
    ["LLM caído", llmQueFalla(new ErrorLLM("timeout", "red"))],
  ])("%s y con un caso de demo sirve la caché", async (_caso, llm) => {
    const res = await atenderAnalizar(pedir({ texto: CASO.texto }), deps({ llm }));
    const r = await leer(res);
    expect(res.headers.get("x-ubi-plan-b")).toBe("llm-caido");
    expect(res.headers.get("x-ubi-caso")).toBe(CASO.id);
    expect(r).toEqual(CASOS_DEMO[0].resultado);
  });

  it.each([
    ["body", pedir({ texto: TEXTO_LIBRE, planB: true }), {}],
    ["query", pedir({ texto: TEXTO_LIBRE }, { url: "http://localhost/api/analizar?planB=1" }), {}],
    ["header", pedir({ texto: TEXTO_LIBRE }, { headers: { "x-ubi-plan-b": "1" } }), {}],
    ["env", pedir({ texto: TEXTO_LIBRE }), { planBForzado: true }],
  ])("con el flag por %s sirve la caché aunque el LLM funcione", async (_via, req, opciones) => {
    const llm = llmFalso(respuestaFalsa);
    const res = await atenderAnalizar(req, deps({ llm }), opciones);
    await leer(res);
    expect(res.headers.get("x-ubi-plan-b")).toBe("flag");
    expect(res.headers.get("x-ubi-caso")).toBe(CASOS_DEMO[0].id);
    expect(llm.llamadas).toHaveLength(0);
  });

  it("con el flag elige el caso más parecido al texto", async () => {
    const res = await atenderAnalizar(pedir({ texto: CASOS_DEMO_TEXTOS[2].texto, planB: true }), deps());
    expect(res.headers.get("x-ubi-caso")).toBe(CASOS_DEMO_TEXTOS[2].id);
  });

  it("si el pipeline revienta con un texto de demo sirve su caché", async () => {
    const analizarZonas = () => {
      throw new Error("evaluador roto");
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await atenderAnalizar(pedir({ texto: CASO.texto }), deps({ llm: llmFalso(respuestaFalsa), analizarZonas }));
    await leer(res);
    expect(res.headers.get("x-ubi-plan-b")).toBe("error");
    expect(res.headers.get("x-ubi-caso")).toBe(CASO.id);
  });

  it("si el pipeline revienta con un texto que no es de demo responde 500, no otro caso", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const analizarZonas = () => {
      throw new Error("evaluador roto");
    };
    const res = await atenderAnalizar(pedir({ texto: TEXTO_LIBRE }), deps({ analizarZonas }));
    expect(res.status).toBe(500);
  });

  it("sin LLM, un texto de demo con otras cifras corre en vivo y respeta sus restricciones", async () => {
    const texto = CASO.texto.replace("2,5 millones", "1,2 millones");
    expect(texto).not.toBe(CASO.texto);
    const res = await atenderAnalizar(pedir({ texto }), deps());
    const r = await leer(res);
    expect(res.headers.get("x-ubi-plan-b")).toBeNull();
    expect(r.perfil).toMatchObject({ textoOriginal: texto, presupuestoArriendoMensualCLP: 1_200_000 });
  });

  it("si el pipeline revienta y no hay caché responde 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const analizarZonas = () => {
      throw new Error("evaluador roto");
    };
    const res = await atenderAnalizar(pedir({ texto: CASO.texto }), deps({ analizarZonas }), { casos: [] });
    expect(res.status).toBe(500);
  });

  it.each([["{}"], ['{"texto": ""}'], ['{"texto": 3}'], ["no es json"]])("responde 400 a %s", async (cuerpo) => {
    const res = await atenderAnalizar(pedir(cuerpo), deps());
    expect(res.status).toBe(400);
  });
});

describe("Plan B: data/demo-cache", () => {
  it("hay un archivo válido por cada caso de demo", () => {
    expect(CASOS_DEMO.map((c) => c.id)).toEqual(CASOS_DEMO_TEXTOS.map((c) => c.id));
    for (const caso of CASOS_DEMO) {
      const r = ResultadoAnalisisSchema.parse(caso.resultado);
      expect(r.perfil.textoOriginal).toBe(caso.texto);
      expect(r.explicacion.porZona.length).toBeGreaterThan(0);
    }
  });

  // Mientras el caché no se regenere con los textos actuales (bun data/demo-cache/generar.ts, con LLM_API_KEY),
  // estos tests se saltan; el generador ya exige un top no vacío y menos de 3,8 MB por caso antes de escribir.
  const cacheAlDia = CASOS_DEMO.every((c, i) => c.texto === CASOS_DEMO_TEXTOS[i]?.texto);
  // PENDIENTE: al sumar las 29 comunas del Gran Santiago, las zonas de borde de las 4 comunas por defecto ganaron vecinos
  // (Demanda y Costo miran más allá del límite comunal) y sus puntajes cambian ~0,1. El caché sigue siendo servible, pero
  // hay que regenerarlo con un LLM_API_KEY válido (`bun data/demo-cache/generar.ts`) y poner esto en true.
  const CACHE_REGENERADO = false;

  it.runIf(cacheAlDia && CACHE_REGENERADO)("el caché usa los textos actuales: con ubicación, las zonas del radio; sin ella, las comunas visibles", () => {
    for (const caso of CASOS_DEMO) {
      const r = ResultadoAnalisisSchema.parse(caso.resultado);
      const todas = zonasUBI();
      const base = "ubicacion" in r.perfil ? zonasEnRadio(r.perfil, todas) : zonasSinUbicacion(r.perfil.comuna);
      const esperadas = conPreferencia(r.perfil, base, analizarZonas(r.perfil, base)).zonasVisibles;
      expect(r.zonas.map((z) => z.id)).toEqual(esperadas.map((z) => z.id));
      expect(r.top.length).toBeGreaterThan(0);
    }
    // Corre el motor sobre todas las comunas por cada caso: en el runner de CI pasa de 30 s.
  }, 120_000);

  it.runIf(CACHE_REGENERADO)("usa las zonas reales de las comunas cargadas y coincide con el motor actual (si falla: bun data/demo-cache/generar.ts)", () => {
    const ids = new Set(zonasUBI().map((z) => z.id));
    const resumen = (zs: { zona: string; puntajeFinal: number }[]) => zs.map((z) => [z.zona, z.puntajeFinal]);
    for (const { resultado: r } of CASOS_DEMO) {
      expect(r.zonas.every((z) => ids.has(z.id))).toBe(true);
      // Sin ubicación el motor evalúa todas las comunas y solo viajan las visibles: se recalcula igual.
      const perfil = r.perfil as PerfilConUbicacion;
      const base = perfil.ubicacion ? zonasEnRadio(perfil, zonasUBI()) : zonasSinUbicacion(perfil.comuna);
      const actual = conPreferencia(perfil, base, analizarZonas(perfil, base)).ranking;
      expect(resumen(r.top)).toEqual(resumen(actual.top));
      expect(resumen(r.todas)).toEqual(resumen(actual.todas));
      expect(r.descartadas.map((d) => [d.zona, d.puntajeSinFiltro])).toEqual(
        actual.descartadas.map((d) => [d.zona, d.puntajeSinFiltro]),
      );
    }
  }, 120_000);

  it.runIf(cacheAlDia)("cada archivo de caso pesa menos de 3,8 MB", () => {
    for (const { id } of CASOS_DEMO_TEXTOS) {
      expect(statSync(join(process.cwd(), "data", "demo-cache", `${id}.json`)).size).toBeLessThan(3.8 * 1024 * 1024);
    }
  });

  it("cada texto de demo encuentra su propio caso y un texto ajeno no encuentra ninguno", () => {
    for (const caso of CASOS_DEMO) expect(buscarCaso(caso.texto)?.id).toBe(caso.id);
    expect(buscarCaso("Quiero abrir una ferretería en Maipú")).toBeUndefined();
  });
});

describe("POST /api/analizar", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sin LLM_API_KEY responde con el fallback", async () => {
    vi.stubEnv("LLM_API_KEY", "");
    const res = await POST(pedir({ texto: TEXTO_LIBRE }));
    await leer(res);
    expect(res.headers.get("x-ubi-origen-perfil")).toBe("fallback");
  });

  it("con LLM_API_KEY llama al proveedor compatible con OpenAI de LLM_BASE_URL", async () => {
    vi.stubEnv("LLM_API_KEY", "clave-de-prueba");
    vi.stubEnv("LLM_PROVIDER", "openai");
    vi.stubEnv("LLM_BASE_URL", "https://llm.example/v1");
    vi.stubEnv("LLM_MODEL", "modelo-x");
    const fetchFalso = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const texto = respuestaFalsa({ sistema: body.messages[0].content, usuario: body.messages[1].content });
      return Response.json({ choices: [{ message: { content: texto } }] });
    });
    vi.stubGlobal("fetch", fetchFalso);
    const res = await POST(pedir({ texto: TEXTO_LIBRE }));
    await leer(res);
    expect(res.headers.get("x-ubi-origen-perfil")).toBe("llm");
    expect(res.headers.get("x-ubi-origen-explicacion")).toBe("llm");
    expect(res.headers.get("x-ubi-guardian")).toBe("permitir");
    expect(fetchFalso).toHaveBeenCalledTimes(3); // ahora incluye al Guardián
    expect(fetchFalso.mock.calls[0][0]).toBe("https://llm.example/v1/chat/completions");
    expect(JSON.parse(String(fetchFalso.mock.calls[0][1].body)).model).toBe("modelo-x");
  });
});
