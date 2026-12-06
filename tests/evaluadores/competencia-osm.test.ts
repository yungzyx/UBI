import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MINIMO_LOCALES_COMUNA,
  aglomeracion,
  competidoresEnEntorno,
  efectoAglomeracion,
  evaluarCompetenciaOsm,
  evaluarCompetenciaZona,
  localesOsm,
} from "@/lib/evaluadores/competencia-osm";
import { catalogo } from "@/lib/normativa/giros";
import { zonasProvidencia } from "@/lib/normativa/grilla";
import { cajaComunas } from "../helpers/caja";
import { consulta, girosDeElemento, indiceEtiquetas } from "../../scripts/datos/osm-providencia";

describe("datos de OSM", () => {
  it("cada local tiene giros del catálogo y el conteo cuadra", () => {
    const ids = new Set(catalogo.giros.map((g) => g.id));
    const conteo: Record<string, number> = {};
    for (const l of localesOsm.locales) {
      expect(l.giros.length).toBeGreaterThan(0);
      for (const g of l.giros) {
        expect(ids.has(g), g).toBe(true);
        conteo[g] = (conteo[g] ?? 0) + 1;
      }
    }
    expect(conteo).toEqual(localesOsm.conteo);
    expect(localesOsm.fuente.nombre).toContain("OpenStreetMap");
  });

  it("los locales caen dentro de las comunas cargadas (caja de sus manzanas más ~1 km)", () => {
    const [oeste, sur, este, norte] = cajaComunas(0.01);
    for (const { coordenadas: [x, y] } of localesOsm.locales) {
      expect(x).toBeGreaterThan(oeste);
      expect(x).toBeLessThan(este);
      expect(y).toBeGreaterThan(sur);
      expect(y).toBeLessThan(norte);
    }
  });
});

describe("tabla de aglomeración", () => {
  it("solo usa giros del catálogo y efectos válidos, cada uno con razón", () => {
    const ids = new Set(catalogo.giros.map((g) => g.id));
    for (const [giro, { efecto, razon }] of Object.entries(aglomeracion.giros)) {
      expect(ids.has(giro), giro).toBe(true);
      expect(["penaliza", "favorece"]).toContain(efecto);
      expect(razon.length).toBeGreaterThan(10);
    }
    expect(aglomeracion.fuentes.every((f) => f.url?.startsWith("https://"))).toBe(true);
  });

  it("un giro no listado usa el efecto por defecto", () => {
    expect(efectoAglomeracion("almacen")).toEqual({ efecto: aglomeracion.efectoPorDefecto });
  });
});

describe("script: etiquetas desde el catálogo", () => {
  const indice = indiceEtiquetas(JSON.parse(readFileSync("data/giros/catalogo.json", "utf8")));

  it("la consulta pide todas las etiquetas del catálogo", () => {
    const q = consulta([...indice.keys()]);
    for (const g of catalogo.giros) for (const t of g.osm) expect(q).toContain(`["${t.split("=")[0]}"="${t.split("=")[1]}"]`);
  });

  it("un elemento puede pertenecer a más de un giro y las etiquetas ajenas se ignoran", () => {
    expect(girosDeElemento({ amenity: "pub", name: "X" }, indice)).toEqual(["bar"]);
    expect(girosDeElemento({ amenity: "cafe", shop: "bakery" }, indice)).toEqual(["cafeteria", "panaderia"]);
    expect(girosDeElemento({ amenity: "bench" }, indice)).toEqual([]);
  });
});

describe("evaluarCompetenciaOsm", () => {
  const zonas = zonasProvidencia.slice(0, 40);

  it("cumple el contrato y discrimina entre zonas", () => {
    const r = evaluarCompetenciaOsm({ giro: "cafeteria" } as never, zonas);
    expect(r.map((x) => x.zona)).toEqual(zonas.map((z) => z.id));
    for (const x of r) {
      expect(x.dimension).toBe("competencia");
      expect(x.puntaje).toBeGreaterThanOrEqual(0);
      expect(x.puntaje).toBeLessThanOrEqual(100);
      for (const e of x.evidencia) expect(e.fuente.nombre).toBeTruthy();
    }
    expect(new Set(r.map((x) => x.puntaje)).size).toBeGreaterThan(5);
  });

  const densidades = (giro: string) => {
    const r = evaluarCompetenciaOsm({ giro } as never, zonasProvidencia);
    return r.map((x) => ({
      puntaje: x.puntaje,
      d: Number(x.evidencia.find((e) => e.dato === "Densidad de competidores")!.valor),
    }));
  };

  it("giro que penaliza la aglomeración (farmacia): más competidores por hectárea → menos puntaje", () => {
    expect(efectoAglomeracion("farmacia").efecto).toBe("penaliza");
    const r = densidades("farmacia");
    for (const a of r) for (const b of r) if (a.d < b.d) expect(a.puntaje).toBeGreaterThanOrEqual(b.puntaje);
  });

  it("giro que favorece la aglomeración (restaurante): más locales del giro cerca → más puntaje", () => {
    expect(efectoAglomeracion("restaurante").efecto).toBe("favorece");
    const r = densidades("restaurante");
    for (const a of r) for (const b of r) if (a.d < b.d) expect(a.puntaje).toBeLessThanOrEqual(b.puntaje);
  });

  it("el efecto y su razón quedan en la evidencia, con las fuentes académicas", () => {
    const r = evaluarCompetenciaZona({ giro: "ropa" }, zonasProvidencia[0]);
    const e = r.evidencia.find((x) => x.dato === "Efecto de la aglomeración para este giro")!;
    expect(String(e.valor)).toMatch(/^favorece \(interpretación de UBI\)/);
    expect(r.fuente.map((f) => f.url)).toEqual(expect.arrayContaining(aglomeracion.fuentes.map((f) => f.url)));
  });

  it("el giro solo cambia qué locales cuenta: cada giro da otro mapa", () => {
    const puntajes = (giro: string) => evaluarCompetenciaOsm({ giro } as never, zonas).map((x) => x.puntaje);
    expect(puntajes("cafeteria")).not.toEqual(puntajes("farmacia"));
  });

  it("los competidores contados son del giro y llevan enlace a OSM", () => {
    const z = zonasProvidencia.find((z) => competidoresEnEntorno("restaurante", z).length > 3)!;
    for (const l of competidoresEnEntorno("restaurante", z)) expect(l.giros).toContain("restaurante");
    const r = evaluarCompetenciaZona({ giro: "restaurante" }, z);
    const cercano = r.evidencia.find((e) => e.dato === "Competidor cercano");
    expect(cercano?.fuente.url).toMatch(/^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/);
  });

  it("un giro casi ausente en OSM da puntaje neutro con advertencia", () => {
    const escaso = catalogo.giros.find((g) => (localesOsm.conteo[g.id] ?? 0) < MINIMO_LOCALES_COMUNA)!;
    const r = evaluarCompetenciaZona({ giro: escaso.id }, zonas[0]);
    expect(r.puntaje).toBe(50);
    expect(r.evidencia.some((e) => e.dato === "Advertencia")).toBe(true);
  });

  it("un giro fuera del catálogo no rompe y queda sin dato", () => {
    const r = evaluarCompetenciaZona({ giro: "fabrica_de_cohetes" }, zonas[0]);
    expect(r.puntaje).toBe(50);
    expect(String(r.evidencia[0].valor)).toContain("sin dato");
  });
});
