import { describe, expect, it } from "vitest";
import {
  frasesNormativa,
  AVISO_DOM,
  elegirDescartadaDestacada,
  explicar,
  explicarConPlantilla,
  extraerNumeros,
  type EntradaExplicador,
} from "@/lib/agentes/explicador";
import { ErrorLLM, type PeticionLLM } from "@/lib/agentes/llm";
import { resultadoAnalisisMock, zonasMock } from "@/lib/mock";
import type { ZonaDescartada } from "@/lib/types";
import { llmFalso, llmQueFalla } from "./llm-falso";

const entrada: EntradaExplicador = {
  perfil: resultadoAnalisisMock.perfil,
  top: resultadoAnalisisMock.top,
  descartadas: resultadoAnalisisMock.descartadas,
  zonas: zonasMock,
};

interface ZonaPrompt {
  zona: string;
  nombre: string;
  evidencia: { id: string; dimension: string; dato: string; valor: number | string; unidad?: string; fuente: string }[];
}

function leerPrompt(p: PeticionLLM): { zonas: ZonaPrompt[] } {
  return JSON.parse(p.usuario);
}

function redactorHonesto(modificar?: (zona: string, borrador: { texto: string; citas: string[] }) => void) {
  return llmFalso((p) => {
    const { zonas } = leerPrompt(p);
    const redactar = (z: ZonaPrompt) => {
      const [e] = z.evidencia;
      const borrador = {
        texto: `${z.nombre} destaca por ${e.dato.toLowerCase()}: ${e.valor} ${e.unidad ?? ""} según ${e.fuente}.`,
        citas: [e.id],
      };
      modificar?.(z.zona, borrador);
      return { zona: z.zona, ...borrador };
    };
    return JSON.stringify({ porZona: zonas.map(redactar) });
  });
}

const TOP_IDS = resultadoAnalisisMock.top.map((z) => z.zona);
const DESCARTADA = resultadoAnalisisMock.descartadas[0].zona;

describe("explicar con LLM", () => {
  it("usa el texto del LLM cuando solo cita evidencia y cifras de la evidencia", async () => {
    const llm = redactorHonesto();
    const r = await explicar(entrada, { llm });
    expect(r.problemas).toEqual([]);
    expect(r.origen).toBe("llm");
    expect(r.explicacion.porZona.map((p) => p.zona)).toEqual(TOP_IDS);
    expect(r.explicacion.descartadaDestacada?.zona).toBe(DESCARTADA);
    resultadoAnalisisMock.top.forEach((z, i) => {
      const p = r.explicacion.porZona[i];
      expect(p.texto).toContain("dato de ejemplo");
      expect(p.texto).toContain(z.normativa.articulo!);
      expect(p.citas).toEqual(expect.arrayContaining(z.normativa.fuente));
      expect(p.citas.length).toBeGreaterThan(z.normativa.fuente.length);
    });
    expect(r.explicacion.descartadaDestacada?.texto).toContain(AVISO_DOM);
    expect(llm.llamadas[0].sistema).toMatch(/SOLO la evidencia/);
  });

  it("rechaza una cifra inventada y cae a la plantilla solo en esa zona", async () => {
    const r = await explicar(entrada, {
      llm: redactorHonesto((zona, b) => {
        if (zona === TOP_IDS[0]) b.texto += " Además pasan 9.999 personas al día.";
      }),
    });
    expect(r.origen).toBe("mixto");
    expect(r.problemas).toContain(`${TOP_IDS[0]}: cifra fuera de la evidencia citada: 9.999`);
    expect(r.explicacion.porZona[0].texto).not.toContain("9.999");
    expect(r.explicacion.porZona[0].texto).toMatch(/es la opción #1/);
  });

  it("no deja pasar cifras que solo calzan con el id de la zona, el puesto o un redondeo a entero", async () => {
    const r = await explicar(entrada, {
      llm: llmFalso((p) => {
        const { zonas } = leerPrompt(p);
        return JSON.stringify({
          porZona: zonas.map((z) => {
            const competencia = z.evidencia.find((e) => e.dimension === "competencia")!;
            const inventada = Number(competencia.valor) + 1;
            return { zona: z.zona, texto: `${z.nombre} tiene ${inventada} locales en radio de 500 m.`, citas: [competencia.id] };
          }),
        });
      }),
    });
    expect(r.origen).toBe("plantilla");
    expect(r.problemas.filter((p) => p.includes("cifra fuera de la evidencia citada"))).toHaveLength(3);
  });

  it("no muestra fuente.detalle al LLM ni admite sus cifras (roles del SII, códigos OSM)", async () => {
    const DETALLE = "admin_level=8, código comunal 13123; de 13 roles muestreados; referencias: rol 15103-86-1";
    const [primera, ...resto] = entrada.top;
    const conDetalle = {
      ...primera,
      resultados: primera.resultados.map((r) => ({
        ...r,
        evidencia: r.evidencia.map((e) => ({ ...e, fuente: { ...e.fuente, detalle: DETALLE } })),
      })),
    };
    const llm = redactorHonesto((zona, b) => {
      if (zona === primera.zona) b.texto += " Hay 8 locales y 13 propiedades.";
    });
    const r = await explicar({ ...entrada, top: [conDetalle, ...resto] }, { llm });
    expect(llm.llamadas[0].usuario).not.toContain("13123");
    expect(llm.llamadas[0].usuario).not.toContain("15103");
    expect(r.problemas).toContain(`${primera.zona}: cifra fuera de la evidencia citada: 8`);
    expect(r.explicacion.porZona[0].texto).not.toContain("8 locales");
    expect(r.explicacion.porZona[0].citas.some((c) => c.detalle === DETALLE)).toBe(true);
  });

  it("registra cuando el LLM no entrega borrador para una zona", async () => {
    const r = await explicar(entrada, { llm: llmFalso(JSON.stringify({ porZona: [] })) });
    expect(r.origen).toBe("plantilla");
    expect(r.problemas).toEqual(TOP_IDS.map((z) => `${z}: sin borrador del LLM`));
  });

  it("acepta un borrador identificado por el nombre de la zona", async () => {
    const r = await explicar(entrada, {
      llm: llmFalso((p) => {
        const { zonas } = leerPrompt(p);
        return JSON.stringify({
          porZona: zonas.map((z) => ({ zona: z.nombre, texto: `${z.nombre}: ${z.evidencia[0].dato}.`, citas: [z.evidencia[0].id] })),
        });
      }),
    });
    expect(r.origen).toBe("llm");
  });

  it("rechaza una cita que no está en la evidencia", async () => {
    const r = await explicar(entrada, {
      llm: redactorHonesto((zona, b) => {
        if (zona === TOP_IDS[1]) b.citas.push("E999");
      }),
    });
    expect(r.problemas).toContain(`${TOP_IDS[1]}: cita fuera de la evidencia: E999`);
    expect(r.explicacion.porZona[1].texto).toMatch(/es la opción #2/);
  });

  it("rechaza citar evidencia de otra zona", async () => {
    let ajena = "";
    const r = await explicar(entrada, {
      llm: redactorHonesto((zona, b) => {
        if (zona === TOP_IDS[0]) ajena = b.citas[0];
        if (zona === TOP_IDS[2]) b.citas = [ajena];
      }),
    });
    expect(r.problemas.some((p) => p.startsWith(`${TOP_IDS[2]}: cita fuera de la evidencia`))).toBe(true);
  });

  it("rechaza mencionar una fuente que no viene en la evidencia", async () => {
    const r = await explicar(entrada, {
      llm: redactorHonesto((zona, b) => {
        if (zona === TOP_IDS[0]) b.texto += " El avalúo fiscal del SII es bajo.";
      }),
    });
    expect(r.problemas.some((p) => p.includes("fuente fuera de la evidencia"))).toBe(true);
  });

  it("rechaza una fuente o cifra respaldada solo por evidencia que no cita", async () => {
    const r = await explicar(entrada, {
      llm: llmFalso((p) => {
        const { zonas } = leerPrompt(p);
        return JSON.stringify({
          porZona: zonas.map((z) => {
            const censo = z.evidencia.find((e) => e.dimension === "demanda")!;
            const otra = z.evidencia.find((e) => e.dimension === "costo")!;
            return { zona: z.zona, texto: `Según el Censo 2024 INE, hay ${censo.valor} hogares.`, citas: [otra.id] };
          }),
        });
      }),
    });
    expect(r.origen).toBe("plantilla");
    expect(r.problemas.some((p) => /fuente fuera de la evidencia citada: (ine|censo)/.test(p))).toBe(true);
    expect(r.problemas.some((p) => p.includes("cifra fuera de la evidencia citada"))).toBe(true);
  });

  it("rechaza que el LLM opine de normativa: el dictamen lo pone el código", async () => {
    const [primera, ...resto] = entrada.top;
    const ambigua = { ...primera, normativa: { ...primera.normativa, permitido: "ambiguo" as const } };
    const r = await explicar(
      { ...entrada, top: [ambigua, ...resto] },
      {
        llm: redactorHonesto((zona, b) => {
          if (zona === TOP_IDS[0]) b.texto += " El PRC permite el giro aquí.";
        }),
      },
    );
    expect(r.problemas).toContain(`${TOP_IDS[0]}: habla de normativa: la agrega el código`);
    expect(r.explicacion.porZona[0].texto).not.toContain("permite el giro aquí");
    expect(r.explicacion.porZona[0].texto).toContain("ambigua");
    expect(r.explicacion.porZona[0].texto).toContain(AVISO_DOM);
  });

  it("la descartada destacada la redacta siempre el código", async () => {
    const r = await explicar(entrada, { llm: redactorHonesto() });
    expect(r.explicacion.descartadaDestacada).toEqual(explicarConPlantilla(entrada).descartadaDestacada);
  });

  it("quita los ids de evidencia que el LLM deja en el texto", async () => {
    const r = await explicar(entrada, {
      llm: redactorHonesto((_zona, b) => {
        b.texto += ` [${b.citas[0]}]`;
      }),
    });
    expect(r.origen).toBe("llm");
    for (const p of r.explicacion.porZona) expect(p.texto).not.toMatch(/\[E\d+\]/);
  });

  it.each([
    ["LLM caído", llmQueFalla(new ErrorLLM("timeout", "red"))],
    ["respuesta sin JSON", llmFalso("No puedo ayudar con eso")],
    ["JSON con otra forma", llmFalso(JSON.stringify({ zonas: [] }))],
  ])("cae a la plantilla completa: %s", async (_caso, llm) => {
    const r = await explicar(entrada, { llm });
    expect(r.origen).toBe("plantilla");
    expect(r.explicacion).toEqual(explicarConPlantilla(entrada));
  });

  it("sin LLM usa la plantilla", async () => {
    const r = await explicar(entrada, { llm: null });
    expect(r.origen).toBe("plantilla");
  });
});

describe("plantilla sin LLM", () => {
  const explicacion = explicarConPlantilla(entrada);

  it("explica el top 3 y la descartada que se ve mejor, con citas", () => {
    expect(explicacion.porZona.map((p) => p.zona)).toEqual(TOP_IDS);
    expect(explicacion.descartadaDestacada?.zona).toBe(DESCARTADA);
    for (const p of [...explicacion.porZona, explicacion.descartadaDestacada!]) {
      expect(p.citas.length).toBeGreaterThan(0);
    }
  });

  it("la descartada cita el artículo del PRC y deriva a la DOM", () => {
    const d = resultadoAnalisisMock.descartadas[0].normativa;
    const texto = explicacion.descartadaDestacada!.texto;
    expect(texto).toContain(d.articulo!);
    expect(texto).toContain(AVISO_DOM);
    expect(explicacion.descartadaDestacada!.citas).toEqual(d.fuente);
  });

  it("solo usa cifras de la evidencia: pasa su propia validación", async () => {
    const r = await explicar(entrada, {
      llm: llmFalso(() =>
        JSON.stringify({
          porZona: explicacion.porZona.map((p, i) => ({ zona: p.zona, texto: p.texto.split(" Normativa:")[0], citas: idsDe(i) })),
        }),
      ),
    });
    expect(r.problemas).toEqual([]);
    expect(r.origen).toBe("llm");
  });

  it("una zona con normativa ambigua deriva a la DOM", () => {
    const [primera, ...resto] = entrada.top;
    const ambigua = { ...primera, normativa: { ...primera.normativa, permitido: "ambiguo" as const } };
    const e = explicarConPlantilla({ ...entrada, top: [ambigua, ...resto] });
    expect(e.porZona[0].texto).toContain("ambigua");
    expect(e.porZona[0].texto).toContain(AVISO_DOM);
  });

  it("sin descartadas no hay descartada destacada", () => {
    expect(explicarConPlantilla({ ...entrada, descartadas: [] }).descartadaDestacada).toBeUndefined();
  });
});

function idsDe(i: number): string[] {
  let n = 0;
  const ids: string[] = [];
  entrada.top.slice(0, 3).forEach((z, j) => {
    const total = z.resultados.filter((r) => r.dimension !== "normativa").flatMap((r) => r.evidencia).length;
    for (let k = 0; k < total; k++) {
      n += 1;
      if (j === i) ids.push(`E${n}`);
    }
  });
  return ids;
}

describe("elegirDescartadaDestacada", () => {
  const base = resultadoAnalisisMock.descartadas[0];
  const d = (zona: string, puntajeSinFiltro: number, permitido: ZonaDescartada["normativa"]["permitido"] = false): ZonaDescartada => ({
    ...base,
    zona,
    puntajeSinFiltro,
    normativa: { ...base.normativa, zona, permitido },
  });

  it("elige la de mayor puntajeSinFiltro prohibida por la normativa", () => {
    expect(elegirDescartadaDestacada([d("a", 60), d("b", 90, "ambiguo"), d("c", 80)])?.zona).toBe("c");
  });

  it("no elige nada si no hay descartadas", () => {
    expect(elegirDescartadaDestacada([])).toBeUndefined();
  });
});

describe("frasesNormativa", () => {
  it("no repite el artículo si la razón ya lo trae", () => {
    const base = { zona: "z1", dimension: "normativa" as const, puntaje: 100, evidencia: [], fuente: [], permitido: true as const };
    expect(
      frasesNormativa({ ...base, articulo: "Art. 6.2.16, cuadro 36", razon: "La zona ECr (Art. 6.2.16, cuadro 36) permite restaurantes." }),
    ).toBe("Normativa: La zona ECr (Art. 6.2.16, cuadro 36) permite restaurantes.");
    expect(frasesNormativa({ ...base, articulo: "Art. 6.2.16", razon: "Permite restaurantes" })).toBe(
      "Normativa: Permite restaurantes (Art. 6.2.16).",
    );
  });
});

describe("extraerNumeros", () => {
  it.each([
    ["1.800.000", [1_800_000]],
    ["12,5", [12.5]],
    ["348", [348]],
    ["1.234", [1234, 1.234]],
    ["1,234", [1234, 1.234]],
  ])("%s", (token, esperados) => {
    expect(extraerNumeros(token)[0].valores.sort()).toEqual(esperados.sort());
  });
});

describe("descartada destacada: puesto sin filtro", () => {
  it("si habría sido la #1, lo dice", async () => {
    const r = await explicar(entrada, { llm: null });
    expect(r.explicacion.descartadaDestacada?.texto).toContain("habría sido tu mejor opción");
  });

  it("si no, dice el puesto entre las zonas donde sí puede abrir", async () => {
    const descartadas = entrada.descartadas.map((d) => ({ ...d, posicionSinFiltro: 4 }));
    const r = await explicar({ ...entrada, descartadas }, { llm: null });
    expect(r.explicacion.descartadaDestacada?.texto).toContain("habría quedado #4 entre las zonas donde sí puedes abrir");
  });
});
