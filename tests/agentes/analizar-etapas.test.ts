import { describe, expect, it } from "vitest";
import { analizar, type DependenciasAnalisis, type EventoEtapa } from "@/lib/agentes/analizar";
import type { PeticionLLM } from "@/lib/agentes/llm";
import { comunaDeZona } from "@/lib/comunas";
import type { PerfilConUbicacion, RankingMotor } from "@/lib/motor";
import type { FactorId, Perfil, Zona, ZonaRankeada } from "@/lib/types";
import { llmFalso } from "./llm-falso";

// Dos comunas sintéticas: 13123 = Providencia, 13120 = Ñuñoa.
const zona = (id: string, lng: number): Zona => ({
  id,
  nombre: id,
  centroide: [lng, -33.43],
  geometria: { type: "Polygon", coordinates: [[[lng, -33.43], [lng + 0.001, -33.43], [lng, -33.431], [lng, -33.43]]] },
});
const ZONAS = [zona("mz-13123000000001", -70.61), zona("mz-13123000000002", -70.612), zona("mz-13120000000001", -70.6), zona("mz-13120000000002", -70.602)];
const PUNTAJE: Record<string, number> = { "mz-13120000000001": 90, "mz-13123000000001": 70, "mz-13123000000002": 60, "mz-13120000000002": 50 };

const vector = (p: number) =>
  ({ demanda: p, atractores: 0, competencia: 0, costo: 0, acceso_metro: 0, acceso_buses: 0, acceso_vehicular: 0 }) as Record<FactorId, number>;

/** Motor falso: puntaje fijo por zona, todas permitidas. */
function motorFalso(_perfil: Perfil, zonas: Zona[]): RankingMotor {
  const todas: ZonaRankeada[] = zonas
    .map((z) => ({
      zona: z.id,
      puntajeFinal: PUNTAJE[z.id],
      puntajes: vector(PUNTAJE[z.id]),
      normativa: { zona: z.id, dimension: "normativa", puntaje: 100, permitido: true, razon: "permitido", evidencia: [], fuente: [] } as ZonaRankeada["normativa"],
      resultados: [],
    }))
    .sort((a, b) => b.puntajeFinal - a.puntajeFinal);
  return { top: todas.slice(0, 3), todas, descartadas: [] };
}

function respuesta(p: PeticionLLM): string {
  if (p.sistema.includes("Guardián")) return JSON.stringify({ veredicto: "permitir", motivo: "criterio 5" });
  if (p.sistema.includes("Intérprete")) {
    return JSON.stringify({ giro: "zapatería", descripcionGiro: "Tienda de zapatos", publicoObjetivo: ["residentes"], factores: { demanda: { peso: 1 } } });
  }
  throw new Error("sin LLM para los textos: plantilla");
}

function deps(llm = llmFalso(respuesta)): DependenciasAnalisis & { llm: ReturnType<typeof llmFalso> } {
  return { llm, obtenerZonas: () => ZONAS, analizarZonas: motorFalso };
}

describe("analizar por etapas", () => {
  it("avisa perfil, motor y ranking en ese orden, antes de terminar", async () => {
    const eventos: EventoEtapa[] = [];
    const { resultado } = await analizar("Quiero abrir una zapatería", deps(), { alEtapa: (e) => eventos.push(e) });
    expect(eventos.map((e) => e.tipo)).toEqual(["perfil", "motor", "ranking"]);
    const [perfil, motor, ranking] = eventos;
    expect(perfil).toMatchObject({ zonasPorAnalizar: 4, comunas: ["providencia", "nunoa"] });
    expect(motor).toMatchObject({ zonas: 4 });
    if (ranking.tipo !== "ranking") throw new Error("se esperaba ranking");
    expect(ranking.resultado.top.map((z) => z.zona)).toEqual(resultado.top.map((z) => z.zona));
    expect(ranking.resultado).not.toHaveProperty("explicacion");
  });

  it("sin preferencia el top es global; con «en Providencia» el top queda allí y compara con Ñuñoa", async () => {
    const libre = await analizar("Quiero abrir una zapatería", deps());
    expect(libre.resultado.top[0].zona).toBe("mz-13120000000001");
    expect(libre.resultado.comparacion).toBeUndefined();

    const { resultado } = await analizar("Quiero abrir una zapatería en Providencia", deps());
    expect(resultado.top.map((z) => comunaDeZona(z.zona))).toEqual(["providencia", "providencia"]);
    expect(resultado.comparacion).toMatchObject({
      preferencia: { comunas: ["providencia"], mejor: { zona: "mz-13123000000001" } },
      motor: { comuna: "nunoa", mejor: { zona: "mz-13120000000001" } },
      diferencia: { puntajeFinal: 20, porFactor: { demanda: 20 } },
    });
    // Viajan las zonas de Providencia y la mejor del motor, no toda Ñuñoa.
    expect(resultado.zonas.map((z) => z.id).sort()).toEqual(["mz-13120000000001", "mz-13123000000001", "mz-13123000000002"]);
  });

  it("refinar: el historial llega al Intérprete aparte y la comuna más reciente manda", async () => {
    const d = deps();
    const { resultado } = await analizar("mejor en Providencia", d, { historial: ["Quiero abrir una zapatería en Ñuñoa"] });
    const peticion = d.llm.llamadas.find((p) => p.sistema.includes("Intérprete"));
    expect(JSON.parse(peticion!.usuario)).toEqual({
      texto_usuario: "mejor en Providencia",
      mensajes_anteriores: ["Quiero abrir una zapatería en Ñuñoa"],
    });
    expect((resultado.perfil as PerfilConUbicacion).comuna).toBe("providencia");
    expect(comunaDeZona(resultado.top[0].zona)).toBe("providencia");
  });

  it("refinar sin LLM: combina los textos y toma la superficie del mensaje más reciente", async () => {
    const { resultado } = await analizar("en realidad son 80 m2", { ...deps(), llm: null }, { historial: ["Zapatería de 50 m2 en Ñuñoa"] });
    expect(resultado.perfil.superficieMinM2).toBe(80);
    expect((resultado.perfil as PerfilConUbicacion).comuna).toBe("nunoa");
  });
});
