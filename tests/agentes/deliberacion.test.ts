import { beforeEach, describe, expect, it } from "vitest";
import {
  deliberar,
  deliberarConPlantilla,
  limpiarCacheDeliberacion,
  posturaDe,
  type EntradaDeliberacion,
} from "@/lib/agentes/deliberacion";
import { AVISO_DOM } from "@/lib/agentes/explicador";
import { ErrorLLM, type PeticionLLM } from "@/lib/agentes/llm";
import { factoresElegidos } from "@/lib/factores";
import { resultadoAnalisisMock, zonasMock } from "@/lib/mock";
import type { ZonaRankeada } from "@/lib/types";
import { llmFalso, llmQueFalla } from "./llm-falso";

interface TurnoPrompt {
  id: string;
  zona: string;
  departamento: string;
  postura: string;
  evidencia: { id: string; dato: string; valor: number | string; unidad?: string }[];
}

function leerPrompt(p: PeticionLLM): { zonas: { nombre: string }[]; turnos: TurnoPrompt[] } {
  return JSON.parse(p.usuario);
}

/** Top del mock con percentiles variados para ver las tres posturas. */
function topVariado(): ZonaRankeada[] {
  const [a, b, c] = structuredClone(resultadoAnalisisMock.top);
  a.puntajes.competencia = 30;
  a.puntajes.costo = 50;
  return [a, b, c];
}

const entrada = (): EntradaDeliberacion => ({ perfil: resultadoAnalisisMock.perfil, top: topVariado(), zonas: zonasMock });
const ELEGIDOS = factoresElegidos(resultadoAnalisisMock.perfil.pesos);
const TOP = resultadoAnalisisMock.top.map((z) => z.zona);

function deliberadorHonesto(
  modificar?: (id: string, b: { texto: string; citas: string[] }) => void,
  resumen?: (zonas: { nombre: string }[], turnos: TurnoPrompt[]) => { texto: string; citas: string[] },
) {
  return llmFalso((p) => {
    const { zonas, turnos } = leerPrompt(p);
    return JSON.stringify({
      intervenciones: turnos.map((t) => {
        const [e] = t.evidencia;
        const b = { texto: `En ${t.zona}, ${e.dato.toLowerCase()}: ${e.valor} ${e.unidad ?? ""}.`, citas: [e.id] };
        modificar?.(t.id, b);
        return { id: t.id, ...b };
      }),
      resumen: resumen?.(zonas, turnos) ?? { texto: `${zonas[0].nombre} queda primera por su equilibrio.`, citas: [turnos[0].evidencia[0].id] },
    });
  });
}

beforeEach(() => limpiarCacheDeliberacion());

describe("posturaDe", () => {
  it("la decide el código con el percentil", () => {
    expect(posturaDe(100)).toBe("a_favor");
    expect(posturaDe(60)).toBe("a_favor");
    expect(posturaDe(59.9)).toBe("neutral");
    expect(posturaDe(40.1)).toBe("neutral");
    expect(posturaDe(40)).toBe("en_contra");
    expect(posturaDe(0)).toBe("en_contra");
  });
});

describe("deliberar sin LLM", () => {
  it("arma con plantilla una intervención por departamento elegido y zona del top, más normativa", async () => {
    const r = await deliberar(entrada(), { llm: null });
    const d = r.deliberacion!;
    expect(d.origen).toBe("plantilla");
    expect(r.problemas).toEqual(["LLM: sin configurar"]);
    expect(d.intervenciones.map((i) => [i.zona, i.departamento])).toEqual(
      TOP.flatMap((zona) => [...ELEGIDOS.map((f) => [zona, f]), [zona, "normativa"]]),
    );
    for (const i of d.intervenciones) {
      expect(i.citas.length).toBeGreaterThan(0);
      expect(i.texto).toContain("dato de ejemplo");
    }
    expect(d.resumen.zonaGanadora).toBe(TOP[0]);
    expect(d.resumen.texto).toMatch(/gana la deliberación/);
    expect(d).toEqual(deliberarConPlantilla(entrada()));
  });

  it("la postura sale del percentil de cada departamento", async () => {
    const d = (await deliberar(entrada(), { llm: null })).deliberacion!;
    const de = (f: string) => d.intervenciones.find((i) => i.zona === TOP[0] && i.departamento === f)!;
    expect(de("demanda").postura).toBe("a_favor");
    expect(de("competencia").postura).toBe("en_contra");
    expect(de("costo").postura).toBe("neutral");
    expect(de("competencia").texto).toMatch(/Juega en contra/);
  });

  it("normativa la escribe el código, con artículo, fuente y aviso de la DOM", async () => {
    const d = (await deliberar(entrada(), { llm: null })).deliberacion!;
    resultadoAnalisisMock.top.forEach((z) => {
      const n = d.intervenciones.find((i) => i.zona === z.zona && i.departamento === "normativa")!;
      expect(n.postura).toBe("a_favor");
      expect(n.texto).toContain(z.normativa.articulo!);
      expect(n.texto).toContain(AVISO_DOM);
      expect(n.citas).toEqual(z.normativa.fuente);
    });
  });

  it("no cambia números ni orden de la entrada", async () => {
    const e = entrada();
    const antes = structuredClone(e.top);
    await deliberar(e, { llm: deliberadorHonesto() });
    expect(e.top).toEqual(antes);
  });

  it("sin top no hay deliberación", async () => {
    const r = await deliberar({ ...entrada(), top: [] }, { llm: deliberadorHonesto() });
    expect(r.deliberacion).toBeUndefined();
  });

  it("omite el departamento que no trae evidencia en una zona", async () => {
    const e = entrada();
    e.top[1].resultados = e.top[1].resultados.filter((r) => r.dimension !== "costo");
    const d = (await deliberar(e, { llm: null })).deliberacion!;
    expect(d.intervenciones.some((i) => i.zona === TOP[1] && i.departamento === "costo")).toBe(false);
    expect(d.intervenciones.some((i) => i.zona === TOP[0] && i.departamento === "costo")).toBe(true);
  });

  it("con una sola zona en el top el moderador lo dice", async () => {
    const d = (await deliberar({ ...entrada(), top: topVariado().slice(0, 1) }, { llm: null })).deliberacion!;
    expect(d.resumen.texto).toMatch(/única zona permitida/);
  });
});

describe("deliberar con LLM", () => {
  it("usa el texto del LLM cuando cita solo evidencia de su departamento", async () => {
    const llm = deliberadorHonesto();
    const r = await deliberar(entrada(), { llm });
    expect(r.problemas).toEqual([]);
    expect(r.deliberacion!.origen).toBe("llm");
    expect(llm.llamadas[0].temperatura).toBe(0);
    const turnos = leerPrompt(llm.llamadas[0]).turnos;
    expect(turnos.find((t) => t.id === "1-competencia")?.postura).toBe("en_contra");
    const i = r.deliberacion!.intervenciones.find((x) => x.zona === TOP[0] && x.departamento === "demanda")!;
    expect(i.texto).toMatch(/^En .*: /);
    expect(i.postura).toBe("a_favor");
    expect(r.deliberacion!.resumen.texto).toMatch(/queda primera/);
  });

  it("rechaza una cifra inventada y cae a la plantilla solo en esa intervención", async () => {
    const r = await deliberar(entrada(), {
      llm: deliberadorHonesto((id, b) => {
        if (id === "1-demanda") b.texto += " Pasan 9.999 personas al día.";
      }),
    });
    expect(r.deliberacion!.origen).toBe("mixto");
    expect(r.problemas).toContain("1-demanda: cifra fuera de la evidencia citada: 9.999");
    const i = r.deliberacion!.intervenciones.find((x) => x.zona === TOP[0] && x.departamento === "demanda")!;
    expect(i.texto).not.toContain("9.999");
    expect(i.texto).toMatch(/Juega a favor/);
  });

  it("un departamento no puede citar evidencia de otro", async () => {
    let ajena = "";
    const llm = llmFalso((p) => {
      const { turnos } = leerPrompt(p);
      ajena = turnos.find((t) => t.id === "1-costo")!.evidencia[0].id;
      return deliberadorHonesto((id, b) => {
        if (id === "1-demanda") b.citas = [ajena];
      }).completar(p);
    });
    const r = await deliberar(entrada(), { llm });
    expect(r.problemas).toContain(`1-demanda: cita fuera de la evidencia: ${ajena}`);
  });

  it("puede citar la evidencia de su departamento en otra zona para comparar", async () => {
    const llm = llmFalso((p) => {
      const { turnos } = leerPrompt(p);
      const otra = turnos.find((t) => t.id === "2-demanda")!.evidencia[0];
      return deliberadorHonesto((id, b) => {
        if (id === "1-demanda") {
          b.texto += ` En la #2 hay ${otra.valor}.`;
          b.citas.push(otra.id);
        }
      }).completar(p);
    });
    const r = await deliberar(entrada(), { llm });
    expect(r.problemas).toEqual([]);
  });

  it("si el resumen habla de normativa usa el del código", async () => {
    const r = await deliberar(entrada(), {
      llm: deliberadorHonesto(undefined, (zonas, turnos) => ({
        texto: `${zonas[0].nombre} gana porque el Plan Regulador lo permite.`,
        citas: [turnos[0].evidencia[0].id],
      })),
    });
    expect(r.problemas).toContain("resumen: habla de normativa: la agrega el código");
    expect(r.deliberacion!.resumen.texto).toMatch(/gana la deliberación/);
    expect(r.deliberacion!.origen).toBe("mixto");
  });

  it("si el LLM falla, todo sale con plantilla", async () => {
    const r = await deliberar(entrada(), { llm: llmQueFalla(new ErrorLLM("timeout", "red")) });
    expect(r.deliberacion).toEqual(deliberarConPlantilla(entrada()));
    expect(r.problemas).toEqual(["LLM: timeout"]);
  });

  it("si el LLM responde algo que no es JSON válido, sale con plantilla", async () => {
    const r = await deliberar(entrada(), { llm: llmFalso("no sé") });
    expect(r.deliberacion!.origen).toBe("plantilla");
  });

  it("cachea la respuesta del LLM para la misma entrada", async () => {
    const llm = deliberadorHonesto();
    const a = await deliberar(entrada(), { llm });
    const b = await deliberar(entrada(), { llm });
    expect(llm.llamadas).toHaveLength(1);
    expect(b).toEqual(a);
  });
});
