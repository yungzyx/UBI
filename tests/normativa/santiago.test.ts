// Normativa del PRC de Santiago (CUT 13101): valida data/normativa/santiago/prc-usos.json y prc-zonas.geojson
// y contrasta puntos concretos de la comuna con el texto de la Ordenanza Local.
// Fuente: Ordenanza Local del PRC de Santiago, texto refundido municipal de junio 2026 (Res. 26 de 1989, D.O. 27-01-1990, y 55
// modificaciones), art. 30 «Usos de suelo y normas específicas» por zona, art. 27 (cuadro CUS 1) y art. 9 (clasificación de locales).
// https://documentos.munistgo.cl/wp-content/uploads/2026/06/Texto-refundido-PRCS-JUNIO-2026.pdf
// OJO: la capa del MINVU solo trae las zonas generales; solo se cargaron A, B, D, E y F. La zona G (contradicción entre la capa y la
// ordenanza), H, las variantes -EI / -Pq y los Sectores Especiales, Zonas de Conservación Histórica y Zonas Típicas del Plano PRS-02H
// quedan sin zonaPRC o como advertencia → «ambiguo» → DOM.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { calcularSello, crearEvaluadorNormativa, parsearTablaUsos, SIN_ZONA_PRC, TablaUsosSchema, zonaEnPunto } from "@/lib/normativa";
import type { Perfil, Zona } from "@/lib/types";
import { factoresDePrueba, pesosCon } from "../helpers/perfil";

const DIR = join(import.meta.dirname, "..", "..", "data");
const leer = (...p: string[]) => JSON.parse(readFileSync(join(DIR, ...p), "utf8"));

const usosJson = leer("normativa", "santiago", "prc-usos.json");
const usosProvidencia = leer("prc-usos.json");
const tabla = parsearTablaUsos(usosJson);
const geo = leer("normativa", "santiago", "prc-zonas.geojson") as FeatureCollection<Polygon | MultiPolygon, Record<string, unknown>> & {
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
  comuna: z.literal("Santiago"),
  fuente: z.object({ nombre: z.string().min(1), detalle: z.string().optional(), url: z.string().url(), fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
});

const zonas: Zona[] = geo.features.map((f: Feature<Polygon | MultiPolygon, Record<string, unknown>>, i) => ({
  id: `santiago-prc-${i}`,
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
  textoOriginal: "test Santiago",
});
const evaluar = crearEvaluadorNormativa(tabla);

describe("data/normativa/santiago: esquemas", () => {
  it("prc-usos.json cumple TablaUsosSchema, es dato real y tiene los mismos giros que Providencia", () => {
    expect(TablaUsosSchema.safeParse(usosJson).success).toBe(true);
    expect(tabla.comuna).toBe("Santiago");
    expect(tabla.datoDeEjemplo).toBe(false);
    expect(tabla.giros).toEqual(usosProvidencia.giros);
    expect(tabla.zonas.map((z) => z.codigo).sort()).toEqual(["A", "B", "D", "E", "F"]);
  });

  it("cada zona tiene una regla por giro y cada regla cita el art. 30 de la ordenanza", () => {
    for (const zona of tabla.zonas) {
      expect(zona.usos.map((u) => u.giro).sort(), zona.codigo).toEqual(tabla.giros.map((g) => g.codigo).sort());
      for (const u of zona.usos) {
        expect(u.articulo, `${u.giro} en ${zona.codigo}`).toMatch(new RegExp(`^Art\\. 30, Zona ${zona.codigo}`));
        expect(u.razon).toMatch(/«.+»/);
        if (u.permitido === "ambiguo") expect(u.razon, `${u.giro} en ${zona.codigo}`).toContain("DOM");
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
    expect(geo.features.length).toBeGreaterThan(150);
  });

  it("las zonas G y H, las variantes -EI y -Pq (parques y equipamiento intercomunal) quedan sin zonaPRC (ambiguo, DOM)", () => {
    let sinZona = 0;
    for (const f of geo.features) {
      const m = String(f.properties.zonaMinvu);
      if (m === "G" || m === "H" || m.includes("-EI") || m.includes("Pq") || /Pq/.test(String(f.properties.nombre))) {
        expect(f.properties.zonaPRC, `${m} ${f.properties.nombre}`).toBeUndefined();
        sinZona++;
      }
    }
    expect(sinZona).toBeGreaterThan(50);
  });
});

// Puntos de control. Coordenadas [lng, lat]; la zona esperada es la de la capa generada (data/normativa/santiago/prc-zonas.geojson).
// Cada resultado esperado está comprobado contra el art. 30 de la ordenanza (cita en el comentario).
type Esperado = Record<string, true | false | "ambiguo">;
const PUNTOS: { nombre: string; punto: [number, number]; zonaPRC: string | undefined; esperado: Esperado }[] = [
  {
    // Plaza de Armas. Art. 30, Zona A: permite «Equipamiento: con las excepciones indicadas en a.2.1) … Comercio … Esparcimiento …
    // Servicios»; a.2.1 prohíbe solo ferias libres, combustibles, reciclaje, «Deporte: Estadios, canchas, centros deportivos, …».
    // El restaurante no está prohibido; el gimnasio podría ser «centros deportivos» → ambiguo.
    nombre: "Plaza de Armas",
    punto: [-70.6506, -33.4372],
    zonaPRC: "A",
    esperado: { restaurante: true, panaderia: true, bar: true, gimnasio: "ambiguo" },
  },
  {
    // Barrio Lastarria (Villavicencio). Misma zona A: oficinas («Servicios») y jardín infantil («Educación») permitidos.
    nombre: "Barrio Lastarria",
    punto: [-70.6397, -33.438],
    zonaPRC: "A",
    esperado: { oficina: true, jardin_infantil: true, cafeteria: true },
  },
  {
    // Metro Universidad de Chile. Art. 30, Zona B: prohíbe solo vehículos, ferias libres, «Deportes: Medialunas», «Esparcimiento:
    // Hipódromos y zoológicos», cementerios y morgue; restaurantes permitidos. La letra h) limita el cambio de destino a
    // «Servicios, Educación, Comercio y/o Esparcimiento» → centro médico y gimnasio ambiguos.
    nombre: "Metro Universidad de Chile",
    punto: [-70.6504, -33.4442],
    zonaPRC: "B",
    esperado: { restaurante: true, comercio_menor: true, centro_medico: "ambiguo", gimnasio: "ambiguo" },
  },
  {
    // Plaza Yungay (Barrio Yungay). Art. 30, Zona D: prohíbe «Deporte: Estadios, centros deportivos, medialunas, coliseos» y
    // «Salud: Hospitales, cementerios, morgue»; restaurantes y centros médicos (no hospitales) permitidos.
    nombre: "Plaza Yungay",
    punto: [-70.67, -33.4392],
    zonaPRC: "D",
    esperado: { restaurante: true, centro_medico: true, veterinaria: true, gimnasio: "ambiguo" },
  },
  {
    // Barrio Franklin. Art. 30, Zona E, cuadro CUS 3: prohíbe «Comercio: … Bares y Pubs» (pero los sectores E2 y E6 los permiten y
    // la capa no los distingue → ambiguo); restaurante y jardín infantil permitidos («Educación: Educación superior» prohibida).
    nombre: "Barrio Franklin",
    punto: [-70.6477, -33.4663],
    zonaPRC: "E",
    esperado: { restaurante: true, jardin_infantil: true, bar: "ambiguo", cafeteria: "ambiguo" },
  },
  {
    // Calle Santa Isabel (corredor). Misma zona E: panadería permitida (taller artesanal TAP N° 4a) y botillería (Comercio) también.
    nombre: "Corredor Santa Isabel",
    punto: [-70.6385, -33.455],
    zonaPRC: "E",
    esperado: { panaderia: true, botilleria: true, oficina: true },
  },
  {
    // Polígono de zona F de unos 20.000 m² (no es parque nombrado «Pq»), tomado de la capa. Art. 30, Zona F: solo «Cultura,
    // Deportes», «Espacio Público» y «Areas Verdes»; «Usos Prohibidos: Todos los no indicados» → restaurante y oficina prohibidos.
    nombre: "Zona F (áreas verdes y espacios públicos)",
    punto: [-70.66581, -33.44049],
    zonaPRC: "F",
    esperado: { restaurante: false, oficina: false, jardin_infantil: false, gimnasio: "ambiguo" },
  },
  {
    // Parque O'Higgins: la capa lo marca «F-PqI Parque O'Higgins» (parque intercomunal, PRMS) → sin zonaPRC → ambiguo (DOM).
    nombre: "Parque O'Higgins (parque intercomunal)",
    punto: [-70.662, -33.463],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", gimnasio: "ambiguo" },
  },
  {
    // Club Hípico: zona H, el art. 30 remite al art. 5.2.4.1 del PRMS, que no se cargó → ambiguo (DOM).
    nombre: "Club Hípico (zona H)",
    punto: [-70.6685, -33.4639],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", comercio_menor: "ambiguo" },
  },
  {
    // Zona G: la ordenanza (2026) dice solo «Espacio Público» y «Areas Verdes», pero la capa del MINVU describe equipamiento
    // (texto de 1990): fuentes en contradicción → sin zonaPRC → ambiguo (DOM).
    nombre: "Zona G",
    punto: [-70.65039, -33.47479],
    zonaPRC: undefined,
    esperado: { oficina: "ambiguo", jardin_infantil: "ambiguo" },
  },
];

describe("puntos de control en Santiago contra la ordenanza", () => {
  it("hay al menos 5 puntos de control", () => expect(PUNTOS.length).toBeGreaterThanOrEqual(5));

  it.each(PUNTOS)("$nombre", ({ punto, zonaPRC, esperado }) => {
    const zona = zonaEnPunto(punto, zonas);
    expect(zona, "el punto cae en algún polígono del PRC").toBeDefined();
    expect(zona!.zonaPRC).toBe(zonaPRC);
    for (const [giro, permitido] of Object.entries(esperado)) {
      const [r] = evaluar(perfil(giro), [zona!]);
      expect(r.permitido, `${giro} en ${zonaPRC ?? "sin zona"}`).toBe(permitido);
      if (permitido === "ambiguo") expect(r.razon).toContain("DOM");
      else if (zonaPRC) expect(r.articulo).toMatch(/^Art\. 30, Zona [ABDEF]/);
    }
    const sello = calcularSello(punto, tabla, zonas);
    expect(sello.zonaPRC).toBe(zonaPRC ?? SIN_ZONA_PRC);
    for (const [giro, permitido] of Object.entries(esperado)) expect(sello.girosPermitidos.includes(giro)).toBe(permitido === true);
  });

  it("el filtro descarta y conserva zonas: el restaurante cambia entre la zona A (permitido) y la zona F (prohibido)", () => {
    const a = zonaEnPunto([-70.6506, -33.4372], zonas)!;
    const f = zonaEnPunto([-70.66581, -33.44049], zonas)!;
    const [ra, rf] = evaluar(perfil("restaurante"), [a, f]);
    expect(ra.permitido).toBe(true);
    expect(rf.permitido).toBe(false);
    expect(rf.puntaje).toBe(0);
  });
});
