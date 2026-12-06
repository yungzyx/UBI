import { describe, expect, it } from "vitest";
import type { Perfil, Zona } from "@/lib/types";
import { crearEvaluadoresEntorno, puntajeLineal, type DatosEntorno } from "@/lib/evaluadores/factores-entorno";

const fuente = { nombre: "Fuente de prueba", fecha: "2026-12-06" };
const perfil = {} as Perfil;

function zona(id: string, lng: number, lat: number): Zona {
  const d = 0.0005;
  return {
    id,
    centroide: [lng, lat],
    geometria: { type: "Polygon", coordinates: [[[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]]] },
  };
}

const zonas = [zona("a", -70.61, -33.43), zona("b", -70.58, -33.43), zona("c", -70.55, -33.43)];

function base(cambios: Partial<DatosEntorno> = {}): DatosEntorno {
  return {
    negocios: { fuente, negocios: { type: "FeatureCollection", features: [] } },
    osm: {
      fuente,
      metro: { type: "FeatureCollection", features: [] },
      paraderos: { type: "FeatureCollection", features: [] },
      viasPrincipales: { type: "FeatureCollection", features: [] },
    },
    avisos: { fuente, avisos: [] },
    personasA: () => 100,
    sueloDe: () => 10,
    fuentes: { censo: fuente, suelo: fuente },
    ...cambios,
  };
}

const negocio = (etiqueta: string, lng: number, lat: number, i: number) => ({
  type: "Feature" as const,
  geometry: { type: "Point" as const, coordinates: [lng, lat] },
  properties: { osm: `node/${i}`, etiqueta },
});

const aviso = (lng: number, lat: number, superficieM2: number | null, precio: number | null) => ({
  coordenadas: [lng, lat] as [number, number],
  superficieM2,
  precioArriendoMensualCLP: precio,
});

describe("puntajeLineal", () => {
  it("100 hasta el pleno, 0 desde el cero y lineal entre medio", () => {
    expect(puntajeLineal(40, 40, 200)).toBe(100);
    expect(puntajeLineal(120, 40, 200)).toBe(50);
    expect(puntajeLineal(250, 40, 200)).toBe(0);
  });
});

describe("factores de la calle, el local y el barrio", () => {
  it("Arriendo por m²: ignora avisos sin superficie o con superficie 0, y sin avisos cerca queda sin dato", () => {
    const d = base({
      avisos: {
        fuente,
        avisos: [
          aviso(-70.6101, -33.4301, 100, 1_000_000), // 10.000 $/m²
          aviso(-70.6101, -33.4301, 0, 50), // se ignora
          aviso(-70.6101, -33.4301, null, 50), // se ignora
          aviso(-70.5801, -33.4301, 100, 2_000_000), // 20.000 $/m²
        ],
      },
    });
    const [a, b, c] = crearEvaluadoresEntorno(d).arriendo_m2(perfil, zonas);
    expect(a.evidencia[0]).toMatchObject({ valor: 10_000 });
    expect(a.puntaje).toBeGreaterThan(b.puntaje);
    expect(c.sinDato).toBe(true);
    expect(c.puntaje).toBe(50);
  });

  it("Nivel del barrio: suelo más caro, más puntaje; sin valor de suelo queda sin dato", () => {
    const suelo: Record<string, number | undefined> = { a: 30, b: 10, c: undefined };
    const [a, b, c] = crearEvaluadoresEntorno(base({ sueloDe: (z) => suelo[z.id] })).nivel_barrio(perfil, zonas);
    expect(a.puntaje).toBeGreaterThan(b.puntaje);
    expect(c).toMatchObject({ sinDato: true, puntaje: 50 });
  });

  it("Pocos vecinos: menos personas a 300 m, más puntaje", () => {
    const personas: Record<string, number> = { "-70.61": 50, "-70.58": 500, "-70.55": 5000 };
    const [a, b, c] = crearEvaluadoresEntorno(base({ personasA: (centro) => personas[String(centro[0])] })).pocos_vecinos(perfil, zonas);
    expect(a.puntaje).toBeGreaterThan(b.puntaje);
    expect(b.puntaje).toBeGreaterThan(c.puntaje);
    expect(a.evidencia[0]).toMatchObject({ valor: 50, unidad: "personas" });
  });

  it("Movimiento y variedad: cuentan todos los negocios y los tipos distintos a 300 m", () => {
    const d = base({
      negocios: {
        fuente,
        negocios: {
          type: "FeatureCollection",
          features: [
            negocio("shop=bakery", -70.6101, -33.4301, 1),
            negocio("shop=bakery", -70.6099, -33.4299, 2),
            negocio("amenity=cafe", -70.61, -33.4302, 3),
            negocio("amenity=cafe", -70.5801, -33.4301, 4),
          ],
        },
      },
    });
    const ev = crearEvaluadoresEntorno(d);
    const [ma, mb] = ev.movimiento_calle(perfil, zonas);
    expect(ma.puntaje).toBeGreaterThan(mb.puntaje);
    const [va, vb] = ev.variedad_comercio(perfil, zonas);
    expect(va.evidencia[0]).toMatchObject({ valor: 2 });
    expect(vb.evidencia[0]).toMatchObject({ valor: 1 });
  });

  it("Locales disponibles: sin ningún aviso en los datos, todas sin dato", () => {
    const r = crearEvaluadoresEntorno(base()).locales_disponibles(perfil, zonas);
    expect(r.every((x) => x.sinDato === true && x.puntaje === 50)).toBe(true);
  });

  it("Frente a una avenida: 100 pegado a la vía y 0 sin vía principal a 200 m", () => {
    const d = base({
      osm: {
        ...base().osm,
        viasPrincipales: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              geometry: { type: "LineString", coordinates: [[-70.611, -33.43], [-70.609, -33.43]] },
              properties: { osm: "way/1", highway: "primary", nombre: "Av. Prueba" },
            },
          ],
        },
      },
    });
    const [a, , c] = crearEvaluadoresEntorno(d).frente_avenida(perfil, zonas);
    expect(a.puntaje).toBe(100);
    expect(a.evidencia[0].dato).toContain("Av. Prueba");
    expect(c.puntaje).toBe(0);
  });
});
