import * as turf from "@turf/turf";
import { describe, expect, it } from "vitest";
import {
  agregarCenso,
  agregarVecindario,
  esMedible,
  evaluarDemandaCenso,
  evaluarDemandaZona,
  manzanasCenso,
  percentil,
  publicos,
  publicosDelPerfil,
} from "@/lib/evaluadores/demanda-censo";
import { PUBLICOS } from "@/lib/agentes/config";
import { zonasProvidencia } from "@/lib/normativa/grilla";

describe("datos", () => {
  it("las manzanas suman la población censada de las comunas cargadas y las edades cuadran", () => {
    const t = { n_per: 0, edades: 0 };
    for (const m of manzanasCenso.features) {
      const p = m.properties;
      t.n_per += p.n_per ?? 0;
      for (const v of ["n_edad_0_5", "n_edad_6_13", "n_edad_14_17", "n_edad_18_24", "n_edad_25_44", "n_edad_45_59", "n_edad_60_mas"]) {
        t.edades += p[v] ?? 0;
      }
    }
    // 4 comunas con datos verificados a mano + 29 comunas del Gran Santiago (Censo 2024, réplica SENAPRED).
    expect(manzanasCenso.features.length).toBe(55_007);
    expect(t.n_per).toBe(6_045_871);
    expect(t.edades).toBe(t.n_per);
    expect(manzanasCenso.fuente.nombre).toContain("Censo");
  });

  it("todo público del Intérprete está definido, y sus variables existen en el Censo", () => {
    for (const { codigo } of PUBLICOS) {
      const def = publicos.publicos[codigo];
      expect(def, codigo).toBeDefined();
      if (esMedible(def)) for (const v of def.variables) expect(manzanasCenso.variables, `${codigo}.${v}`).toContain(v);
      else expect(def.sinDato.length).toBeGreaterThan(0);
    }
  });

  it("cada manzana cae en a lo más una zona de análisis", () => {
    const total = zonasProvidencia.reduce((s, z) => s + agregarCenso(z.geometria).manzanas, 0);
    expect(total).toBeLessThanOrEqual(manzanasCenso.features.length);
    expect(total).toBeGreaterThan(700); // el resto cae en parques, AVC o astillas sin zona
  });
});

describe("percentil", () => {
  it("cuenta los empates como la mitad", () => {
    expect(percentil(5, [1, 2, 3, 4])).toBe(100);
    expect(percentil(0, [1, 2, 3, 4])).toBe(0);
    expect(percentil(2, [1, 2, 3, 4])).toBe(38);
    expect(percentil(1, [])).toBe(50);
  });
});

describe("evaluarDemandaCenso", () => {
  const zonas = zonasProvidencia.slice(0, 40);

  it("sin público en el perfil usa el por defecto (residentes)", () => {
    expect(publicosDelPerfil({ publicoObjetivo: [] })).toEqual(["residentes"]);
  });

  it("cumple el contrato: una salida por zona, puntaje 0-100, dimensión demanda, evidencia con fuente", () => {
    const r = evaluarDemandaCenso({ publicoObjetivo: ["residentes"] } as never, zonas);
    expect(r.map((x) => x.zona)).toEqual(zonas.map((z) => z.id));
    for (const x of r) {
      expect(x.dimension).toBe("demanda");
      expect(x.puntaje).toBeGreaterThanOrEqual(0);
      expect(x.puntaje).toBeLessThanOrEqual(100);
      expect(x.fuente[0].nombre).toContain("Censo");
      for (const e of x.evidencia) expect(e.fuente.nombre).toBeTruthy();
    }
    expect(new Set(r.map((x) => x.puntaje)).size).toBeGreaterThan(5); // discrimina entre zonas
  });

  it("el puntaje de una zona no depende de qué otras zonas vengan en la llamada", () => {
    const sola = evaluarDemandaZona({ publicoObjetivo: ["adultos_mayores"] }, zonas[3]);
    const enGrupo = evaluarDemandaCenso({ publicoObjetivo: ["adultos_mayores"] } as never, zonas)[3];
    expect(sola.puntaje).toBe(enGrupo.puntaje);
  });

  it("el percentil compara con el vecindario de cada manzana cargada, sea cual sea el público y el radio", () => {
    // Referencia recalculada aquí, público por público: el mismo radio alrededor de un punto interior de cada manzana.
    const puntos = manzanasCenso.features.map((m) => turf.pointOnFeature(m).geometry.coordinates as [number, number]);
    for (const [codigo, radioM] of [["adultos_mayores", 400], ["residentes", 400], ["adultos_mayores", 700]] as const) {
      const def = publicos.publicos[codigo];
      if (!esMedible(def)) throw new Error(`${codigo} debería ser medible`);
      const cantidad = (totales: Record<string, number>) => def.variables.reduce((s, v) => s + (totales[v] ?? 0), 0);
      const referencia = puntos.map((p) => cantidad(agregarVecindario(p, radioM).totales)).sort((a, b) => a - b);
      const perfil = { publicoObjetivo: [], factores: { parametros: { demanda: { publicos: [codigo], radioM } } } } as never;
      for (const zona of zonas.slice(0, 8)) {
        const n = cantidad(agregarVecindario(zona.centroide, radioM).totales);
        expect(evaluarDemandaZona(perfil, zona).puntaje, `${codigo} a ${radioM} m en ${zona.id}`).toBe(percentil(n, referencia));
      }
    }
  });

  it("el público cambia el ranking: no es un evaluador de un solo giro", () => {
    const orden = (publico: string) =>
      evaluarDemandaCenso({ publicoObjetivo: [publico] } as never, zonasProvidencia)
        .sort((a, b) => b.puntaje - a.puntaje)
        .slice(0, 10)
        .map((x) => x.zona);
    expect(orden("familias_jovenes")).not.toEqual(orden("estudiantes"));
  });

  it("un público que el Censo no mide queda declarado y no inventa puntaje", () => {
    const r = evaluarDemandaZona({ publicoObjetivo: ["trabajadores_oficina"] }, zonas[0]);
    expect(r.puntaje).toBe(50);
    expect(r.evidencia.some((e) => String(e.valor).startsWith("sin dato"))).toBe(true);
  });

  it("con un público medible y otro no, el puntaje sale solo del medible", () => {
    const solo = evaluarDemandaZona({ publicoObjetivo: ["ninos"] }, zonas[5]);
    const mixto = evaluarDemandaZona({ publicoObjetivo: ["ninos", "turistas"] }, zonas[5]);
    expect(mixto.puntaje).toBe(solo.puntaje);
  });

  it("un público desconocido no rompe el evaluador", () => {
    const r = evaluarDemandaZona({ publicoObjetivo: ["astronautas"] }, zonas[0]);
    expect(r.puntaje).toBe(50);
  });
});

describe("demanda con el perfil del motor", () => {
  const z = zonasProvidencia[0];
  it("usa los públicos y el radio que eligió la IA", () => {
    const p = { publicoObjetivo: ["residentes"], factores: { parametros: { demanda: { publicos: ["adultos_mayores"], radioM: 800 } }, justificacion: {}, origen: "llm" } } as never;
    const r = evaluarDemandaZona(p, z);
    expect(r.evidencia.some((e) => e.dato.includes("60 años") && e.dato.includes("800 m"))).toBe(true);
  });
  it("cubre los públicos del intérprete con dato del censo", () => {
    for (const c of ["escolares", "adolescentes", "jovenes", "adultos_jovenes", "adultos"]) expect(publicos.publicos[c]).toBeDefined();
  });
});
