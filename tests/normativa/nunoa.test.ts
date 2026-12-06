// Normativa del PRC de Ñuñoa (CUT 13120): valida data/normativa/nunoa/prc-usos.json y prc-zonas.geojson
// y contrasta puntos concretos de la comuna con el texto de la Ordenanza Local.
// Fuente: Ordenanza PRC de Ñuñoa, texto refundido por Asesoría Urbana, actualizado abril 2025
// https://www.nunoa.cl/app/uploads/2025/06/Ordenanza-PRC-Texto-Refundido-incluye-Fallo-Enmienda-1-1.pdf
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { calcularSello, crearEvaluadorNormativa, parsearTablaUsos, SIN_ZONA_PRC, TablaUsosSchema, zonaEnPunto } from "@/lib/normativa";
import type { Zona } from "@/lib/types";
import { factoresDePrueba, pesosCon } from "../helpers/perfil";
import type { Perfil } from "@/lib/types";

const DIR = join(import.meta.dirname, "..", "..", "data");
const leer = (...p: string[]) => JSON.parse(readFileSync(join(DIR, ...p), "utf8"));

const usosJson = leer("normativa", "nunoa", "prc-usos.json");
const usosProvidencia = leer("prc-usos.json");
const tabla = parsearTablaUsos(usosJson);
const geo = leer("normativa", "nunoa", "prc-zonas.geojson") as FeatureCollection<Polygon | MultiPolygon, Record<string, unknown>> & {
  metadata: unknown;
};

// Mismo esquema de propiedades que data/prc-zonas.geojson (PropsPRC de scripts/datos/construir.ts).
const PropsPRC = z.object({
  zonaMinvu: z.string().min(1),
  uso: z.string(),
  edificacion: z.string(),
  zonaPRC: z.string().min(1).optional(),
  nombre: z.string().min(1),
});
const Metadata = z.object({
  comuna: z.literal("Ñuñoa"),
  fuente: z.object({ nombre: z.string().min(1), detalle: z.string().optional(), url: z.string().url(), fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
});

const zonas: Zona[] = geo.features.map((f: Feature<Polygon | MultiPolygon, Record<string, unknown>>, i) => ({
  id: `nunoa-prc-${i}`,
  nombre: String(f.properties.nombre),
  geometria: f.geometry,
  centroide: [0, 0],
  ...(f.properties.zonaPRC ? { zonaPRC: String(f.properties.zonaPRC) } : {}),
}));

const perfil = (giro: string): Perfil => ({
  giro,
  descripcionGiro: giro,
  publicoObjetivo: [],
  pesos: pesosCon({ demanda: 0.25, competencia: 0.25, costo: 0.25, acceso_metro: 0.25 }),
  factores: factoresDePrueba(giro),
  textoOriginal: "test Ñuñoa",
});
const evaluar = crearEvaluadorNormativa(tabla);

describe("data/normativa/nunoa: esquemas", () => {
  it("prc-usos.json cumple TablaUsosSchema, es dato real y tiene los mismos giros que Providencia", () => {
    expect(TablaUsosSchema.safeParse(usosJson).success).toBe(true);
    expect(tabla.comuna).toBe("Ñuñoa");
    expect(tabla.datoDeEjemplo).toBe(false);
    expect(tabla.giros).toEqual(usosProvidencia.giros);
  });

  it("cada zona tiene una regla por giro y cada regla cita un artículo de la ordenanza", () => {
    for (const zona of tabla.zonas) {
      expect(zona.usos.map((u) => u.giro).sort(), zona.codigo).toEqual(tabla.giros.map((g) => g.codigo).sort());
      for (const u of zona.usos) {
        expect(u.articulo, `${u.giro} en ${zona.codigo}`).toMatch(/^Art\. 2[56], (Zonas?|Sub-Zona) /);
        expect(u.razon).toMatch(/«.+»/);
      }
    }
  });

  it("prc-zonas.geojson tiene el esquema de data/prc-zonas.geojson y sus zonaPRC están todas en la tabla", () => {
    expect(geo.type).toBe("FeatureCollection");
    Metadata.parse(geo.metadata);
    const codigos = new Set(tabla.zonas.map((z) => z.codigo));
    const usadas = new Set<string>();
    for (const f of geo.features) {
      expect(["Polygon", "MultiPolygon"]).toContain(f.geometry.type);
      const p = PropsPRC.parse(f.properties);
      if (p.zonaPRC) {
        expect(codigos).toContain(p.zonaPRC);
        usadas.add(p.zonaPRC);
      }
    }
    // toda zona de la tabla aparece en la capa (no hay reglas huérfanas)
    expect([...usadas].sort()).toEqual([...codigos].sort());
    expect(geo.features.length).toBeGreaterThan(1500);
  });

  it("las zonas patrimoniales y las áreas verdes quedan sin zonaPRC (ambiguo, DOM)", () => {
    for (const f of geo.features) {
      const m = String(f.properties.zonaMinvu);
      if (/^(MH|ZT|ICH|ZCH)-/.test(m) || ["Áreas verdes", "PM y AP", "UMCE", "UCH", "CD", "Z-US"].includes(m)) {
        expect(f.properties.zonaPRC, m).toBeUndefined();
      }
    }
  });
});

// Puntos de control. Coordenadas [lng, lat]; la dirección es la de OpenStreetMap (Nominatim) para ese punto.
// Cada resultado esperado está comprobado contra el art. 25 de la ordenanza (cita en el comentario).
type Esperado = Record<string, true | false | "ambiguo">;
const PUNTOS: { nombre: string; punto: [number, number]; zonaPRC: string | undefined; esperado: Esperado }[] = [
  {
    // Plaza Ñuñoa: la capa la marca «Áreas verdes». No es una zona de uso con cuadro del art. 25 → sin zonaPRC.
    nombre: "Plaza Ñuñoa",
    punto: [-70.5937, -33.4561],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", bar: "ambiguo", comercio_menor: "ambiguo" },
  },
  {
    // Jorge Washington, Barrio Plaza Ñuñoa (eje bohemio). Art. 25, Sub-Zona Z-4C + RB: «Normativa correspondiente
    // a Z-4C, donde + RB significa que se permite además las actividades “restaurantes” y “bares”».
    // Panadería: Z-4C prohíbe «Actividades Productivas: Todas en general» → ambiguo (elaboración vs. venta).
    nombre: "Jorge Washington, Barrio Plaza Ñuñoa",
    punto: [-70.5943, -33.45385],
    zonaPRC: "Z-4C+RB",
    esperado: { restaurante: true, bar: true, panaderia: "ambiguo" },
  },
  {
    // Av. Italia 1661 (Barrio Italia, lado Ñuñoa). Art. 25, Sub-Zona Z-4C + R: «se permite además la actividad
    // “restaurantes”»; los «Bares» siguen prohibidos por la norma de Z-4C («Comercio: ... Restaurantes, Bares»).
    nombre: "Av. Italia 1661, Barrio Italia",
    punto: [-70.6244, -33.4496],
    zonaPRC: "Z-4C+R",
    esperado: { restaurante: true, bar: false, cafeteria: true },
  },
  {
    // Av. Irarrázaval, frente norte en Barrio Javiera Carrera (Farmacia Pucón). Art. 25, Zona Z-1B: permite
    // «Equipamiento» y solo prohíbe zoológicos, casinos, cementerios, cárceles, «Centro Comercial Cerrado (Mall)» y
    // «Actividades Productivas: Todas». Comercio minorista y bares no están en la lista; la panadería queda ambigua.
    nombre: "Av. Irarrázaval, frente norte (Barrio Javiera Carrera)",
    punto: [-70.6231, -33.4537],
    zonaPRC: "Z-1B",
    esperado: { comercio_menor: true, bar: true, panaderia: "ambiguo" },
  },
  {
    // Matta Oriente 730, interior de la misma cuadra al sur de Irarrázaval. Art. 25, Zonas Z-4, Z-4m, Z-4A, Z-4B y
    // Z-4C: prohíbe «Comercio: ... Restaurantes, Bares, y Distribuidoras de gas licuado»; el local comercial no.
    nombre: "Matta Oriente 730 (interior, Barrio Javiera Carrera)",
    punto: [-70.6226, -33.45445],
    zonaPRC: "Z-4C",
    esperado: { restaurante: false, bar: false, comercio_menor: true },
  },
  {
    // Villa Los Presidentes (barrio residencial). Zona Z-4m, mismo art. 25 que Z-4: «Restaurantes, Bares» prohibidos;
    // en Educación solo se prohíben «Locales de Educación superior, Técnica y centros de Capacitación» (jardín sí);
    // en Deportes solo «Estadios, Saunas, baños turcos» (gimnasio sí).
    nombre: "Villa Los Presidentes",
    punto: [-70.5926, -33.4673],
    zonaPRC: "Z-4m",
    esperado: { restaurante: false, jardin_infantil: true, gimnasio: true },
  },
  {
    // Instituto de Salud Pública, Av. Marathon 1000. Art. 25, Zona ZI-1: permite «Actividades Productivas: Todas»
    // y prohíbe «Restaurantes, Bares».
    nombre: "ISP, Av. Marathon 1000",
    punto: [-70.6163, -33.4641],
    zonaPRC: "ZI-1",
    esperado: { restaurante: false, panaderia: true, bar: false },
  },
  {
    // Estadio Nacional: Monumento Histórico MH 1 (art. 31), con usos propios que no se cargaron → sin zonaPRC.
    nombre: "Estadio Nacional",
    punto: [-70.6133, -33.4644],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", gimnasio: "ambiguo" },
  },
  {
    // Faja ferroviaria de San Eugenio. Art. 26, Zona Z R-1: «solo se permiten edificaciones e instalaciones propias
    // de la Estación, desvíos y líneas ferroviarias (actual Metro S.A.)».
    nombre: "Faja ferroviaria San Eugenio (Z-R1)",
    punto: [-70.6269, -33.4596],
    zonaPRC: "Z-R1",
    esperado: { comercio_menor: false, cafeteria: false, oficina: false },
  },
];

describe("puntos de control en Ñuñoa contra la ordenanza", () => {
  it.each(PUNTOS)("$nombre", ({ punto, zonaPRC, esperado }) => {
    const zona = zonaEnPunto(punto, zonas);
    expect(zona, "el punto cae en algún polígono del PRC").toBeDefined();
    expect(zona!.zonaPRC).toBe(zonaPRC);
    for (const [giro, permitido] of Object.entries(esperado)) {
      const [r] = evaluar(perfil(giro), [zona!]);
      expect(r.permitido, `${giro} en ${zonaPRC ?? "sin zona"}`).toBe(permitido);
      if (permitido === "ambiguo") expect(r.razon).toContain("DOM");
      else expect(r.articulo).toMatch(/^Art\. 2[56]/);
    }
    const sello = calcularSello(punto, tabla, zonas);
    expect(sello.zonaPRC).toBe(zonaPRC ?? SIN_ZONA_PRC);
    for (const [giro, permitido] of Object.entries(esperado)) expect(sello.girosPermitidos.includes(giro)).toBe(permitido === true);
  });

  it("el filtro descarta y conserva zonas: el restaurante cambia entre el frente de Irarrázaval y el interior de la cuadra", () => {
    const frente = zonaEnPunto([-70.6231, -33.4537], zonas)!;
    const interior = zonaEnPunto([-70.6226, -33.45445], zonas)!;
    const [a, b] = evaluar(perfil("restaurante"), [frente, interior]);
    expect(a.permitido).toBe(true);
    expect(b.permitido).toBe(false);
    expect(b.puntaje).toBe(0);
  });
});
