import { describe, expect, it } from "vitest";
import type { Perfil, Zona } from "@/lib/types";
import type { DatosNegocios } from "@/lib/evaluadores/osm-datos";
import { crearEvaluadoresLugares, ETIQUETAS_LUGARES, expandirEtiquetas } from "@/lib/evaluadores/factores-lugares";

const fuente = { nombre: "OSM de prueba", fecha: "2026-12-06" };
const perfil = {} as Perfil;

function zona(id: string, lng: number, lat: number): Zona {
  const d = 0.0005;
  return {
    id,
    centroide: [lng, lat],
    geometria: { type: "Polygon", coordinates: [[[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]]] },
  };
}

function datos(puntos: [string, number, number][]): DatosNegocios {
  return {
    fuente,
    negocios: {
      type: "FeatureCollection",
      features: puntos.map(([etiqueta, lng, lat], i) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [lng, lat] },
        properties: { osm: `node/${i}`, etiqueta },
      })),
    },
  };
}

describe("expandirEtiquetas", () => {
  it("expande el comodín clave=* y descarta las etiquetas que no existen en los datos", () => {
    expect(expandirEtiquetas(["office=*", "shop=bakery", "shop=nada"], { "office=it": 1, "office=company": 2, "shop=bakery": 3 })).toEqual([
      "office=it",
      "office=company",
      "shop=bakery",
    ]);
  });
});

describe("factores de lugares cercanos", () => {
  const zonas = [zona("a", -70.61, -33.43), zona("b", -70.58, -33.43), zona("c", -70.55, -33.43)];

  it("hay una configuración por cada uno de los 18 factores de conteo", () => {
    expect(Object.keys(ETIQUETAS_LUGARES)).toHaveLength(18);
  });

  it("Oficinas no cuenta lo que ya cuentan Universidades y Municipio (no se cuenta dos veces)", () => {
    const d = datos([
      ["office=company", -70.6101, -33.4301],
      ["office=government", -70.6101, -33.4301],
      ["office=notary", -70.6101, -33.4301],
      ["office=educational_institution", -70.6101, -33.4301],
    ]);
    const [a] = crearEvaluadoresLugares(d).oficinas(perfil, zonas);
    expect(a.evidencia[0]).toMatchObject({ valor: 1 });
  });

  it("Centros de salud: más hospitales a 600 m, más puntaje, con la evidencia nombrada", () => {
    const d = datos([
      ["amenity=hospital", -70.6101, -33.4301],
      ["amenity=clinic", -70.6099, -33.4299],
      ["amenity=dentist", -70.61, -33.4302],
      ["amenity=hospital", -70.5801, -33.4301],
      ["shop=bakery", -70.55, -33.43],
    ]);
    const [a, b, c] = crearEvaluadoresLugares(d).salud(perfil, zonas);
    expect(a.dimension).toBe("salud");
    expect(a.puntaje).toBeGreaterThan(b.puntaje);
    expect(b.puntaje).toBeGreaterThan(c.puntaje);
    expect(a.evidencia[0]).toMatchObject({ dato: "Centros de salud a 600 m", valor: 3 });
  });

  it("sin ningún lugar de ese tipo en los datos, todas las zonas quedan sin dato (neutro)", () => {
    const r = crearEvaluadoresLugares(datos([["shop=bakery", -70.61, -33.43]])).vida_nocturna(perfil, zonas);
    expect(r.every((x) => x.sinDato === true && x.puntaje === 50)).toBe(true);
  });
});
