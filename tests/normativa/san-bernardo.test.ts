// Normativa del PRC de San Bernardo (CUT 13401): valida data/normativa/san-bernardo/prc-usos.json y prc-zonas.geojson
// y contrasta puntos concretos de la comuna con el texto de la Ordenanza Local.
// Fuente: Ordenanza Local del PRC de San Bernardo y Lo Herrera (D.A. 3.855/2006, D.O. 13-06-2006), arts. 22 a 29 y 51 a 82,
// con el D.S. N° 34/2017 MINVU (subzonas ZU5-2 y ZU7-1). https://www.sanbernardo.cl/plan-regulador/
// OJO: el PDF de la municipalidad es el texto original escaneado (se leyó con OCR) y no un refundido; la ordenanza clasifica
// por clases de equipamiento de la OGUC (art. 23 y art. 2.1.33), no por giros. Las zonas especiales ZE2 a ZE5, ZE7, la franja
// ferroviaria, los parques y el espacio público quedan sin zonaPRC → «ambiguo» → DOM.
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

const usosJson = leer("normativa", "san-bernardo", "prc-usos.json");
const usosProvidencia = leer("prc-usos.json");
const tabla = parsearTablaUsos(usosJson);
const geo = leer("normativa", "san-bernardo", "prc-zonas.geojson") as FeatureCollection<Polygon | MultiPolygon, Record<string, unknown>> & {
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
  comuna: z.literal("San Bernardo"),
  fuente: z.object({ nombre: z.string().min(1), detalle: z.string().optional(), url: z.string().url(), fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
});

const zonas: Zona[] = geo.features.map((f: Feature<Polygon | MultiPolygon, Record<string, unknown>>, i) => ({
  id: `san-bernardo-prc-${i}`,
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
  textoOriginal: "test San Bernardo",
});
const evaluar = crearEvaluadorNormativa(tabla);

describe("data/normativa/san-bernardo: esquemas", () => {
  it("prc-usos.json cumple TablaUsosSchema, es dato real y tiene los mismos giros que Providencia", () => {
    expect(TablaUsosSchema.safeParse(usosJson).success).toBe(true);
    expect(tabla.comuna).toBe("San Bernardo");
    expect(tabla.datoDeEjemplo).toBe(false);
    expect(tabla.giros).toEqual(usosProvidencia.giros);
  });

  it("cada zona tiene una regla por giro, cita su artículo y las ambiguas derivan a la DOM", () => {
    for (const zona of tabla.zonas) {
      expect(zona.usos.map((u) => u.giro).sort(), zona.codigo).toEqual(tabla.giros.map((g) => g.codigo).sort());
      for (const u of zona.usos) {
        expect(u.articulo, `${u.giro} en ${zona.codigo}`).toMatch(/^(Art\. \d+|D\.S\. 34\/2017 MINVU, art\. [45])/);
        expect(u.razon).toMatch(/«.+»/);
        if (u.permitido === "ambiguo") expect(u.razon, `${u.giro} en ${zona.codigo}`).toContain("DOM");
        // un «permitido» nunca va sin su advertencia de condiciones del predio
        if (u.permitido === true) expect(u.razon, `${u.giro} en ${zona.codigo}`).toContain("Depende del predio");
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
    expect(geo.features.length).toBe(88);
  });

  it("las zonas especiales que remiten al PRMS o a otra zona quedan sin zonaPRC (ambiguo, DOM)", () => {
    let sinZona = 0;
    for (const f of geo.features) {
      const m = String(f.properties.zonaMinvu);
      if (/^(ZE[2-57]|FFCC|PP-\d|EP)$/.test(m)) {
        expect(f.properties.zonaPRC, m).toBeUndefined();
        sinZona++;
      }
    }
    expect(sinZona).toBe(36);
  });
});

// Puntos de control. Coordenadas [lng, lat] de lugares reales de San Bernardo (OpenStreetMap); cada zona esperada es la de la
// capa generada y cada resultado está comprobado contra el texto de la ordenanza (cita en el comentario).
type Esperado = Record<string, true | false | "ambiguo">;
const PUNTOS: { nombre: string; punto: [number, number]; zonaPRC: string | undefined; esperado: Esperado }[] = [
  {
    // Plaza de Armas. Art. 55, zona ZU1.1: permite «comercio, servicios y esparcimiento» y educación; prohíbe «Hospitales, Clínicas y Casas de
    // Reposo, y todos los usos de suelo que requieran de tranquilidad y silencio». Un centro médico (Servicios, OGUC 2.1.33) queda ambiguo.
    nombre: "Plaza de Armas",
    punto: [-70.7044885, -33.5922771],
    zonaPRC: "ZU1.1",
    esperado: { restaurante: true, bar: true, jardin_infantil: true, centro_medico: "ambiguo", panaderia: "ambiguo" },
  },
  {
    // Barrio Esmeralda (centro). Art. 56, zona ZU1.2: comercio, servicios y esparcimiento permitidos; prohíbe «las discotecas» pero no bares ni
    // restaurantes. Sin actividad productiva permitida, una panadería (que puede elaborar) queda ambiguo.
    nombre: "Barrio Esmeralda (centro)",
    punto: [-70.699, -33.599],
    zonaPRC: "ZU1.2",
    esperado: { restaurante: true, bar: true, oficina: true, panaderia: "ambiguo", veterinaria: "ambiguo" },
  },
  {
    // Población Obrero Ferroviaria (Juanita Aguirre). Art. 57, zona ZU1.3: «deporte, salud, comercio, servicios, seguridad, educación...».
    nombre: "Población Obrero Ferroviaria (centro sur)",
    punto: [-70.698, -33.61],
    zonaPRC: "ZU1.3",
    esperado: { restaurante: true, gimnasio: true, jardin_infantil: true },
  },
  {
    // Estación San Bernardo. Art. 62, zona ZU6: comercio y servicios permitidos con «Actividades productivas de tipo inofensivo»; prohíbe
    // «los locales destinados exclusivamente a la venta de alcohol». Es zona residencial (Art. 51): bar y botillería prohibidos por el Art. 23.
    nombre: "Estación San Bernardo",
    punto: [-70.6982207, -33.5944452],
    zonaPRC: "ZU6",
    esperado: { panaderia: true, cafeteria: true, restaurante: "ambiguo", botilleria: false, bar: false },
  },
  {
    // Av. Presidente Jorge Alessandri con Av. Lo Blanco. Art. 74, zona ZI1: «Equipamiento de comercio, servicios, deporte, social y seguridad»;
    // prohíbe «Los locales destinados exclusivamente a la venta de alcohol» y solo admite educación técnico profesional (no prebásica).
    nombre: "Av. Presidente Jorge Alessandri con Av. Lo Blanco (zona industrial ZI1)",
    punto: [-70.7132204, -33.5738362],
    zonaPRC: "ZI1",
    esperado: { gimnasio: true, comercio_menor: true, botilleria: false, jardin_infantil: false, restaurante: "ambiguo" },
  },
  {
    // Calle El Pinar (El Nocedal). Art. 75, zona ZI2: «Equipamiento deporte, esparcimiento, comercio, seguridad y servicios; postas de urgencia,
    // centros médicos sólo de atención ambulatoria...»; prohíbe «los locales destinados exclusivamente a la venta de alcohol».
    nombre: "Calle El Pinar, El Nocedal (zona industrial ZI2)",
    punto: [-70.71468, -33.56208],
    zonaPRC: "ZI2",
    esperado: { restaurante: true, centro_medico: true, botilleria: false, jardin_infantil: false },
  },
  {
    // Camino Nos a Los Morros. Art. 71, zona ZUE4: sin deporte en los usos permitidos (solo restringido) → gimnasio ambiguo; zona residencial de
    // extensión (Art. 51) → bar prohibido por el Art. 23.
    nombre: "Camino Nos a Los Morros (ZUE4)",
    punto: [-70.6946863, -33.640186],
    zonaPRC: "ZUE4",
    esperado: { jardin_infantil: true, cafeteria: true, gimnasio: "ambiguo", bar: false, restaurante: "ambiguo" },
  },
  {
    // Calle México, Villa Estrella del Sur (Triángulo Gran Avenida). Art. 59, zona ZU3: comercio y servicios, sin educación en el texto de
    // la ordenanza (la capa del MINVU sí la lista) → jardín infantil ambiguo; un bar queda ambiguo porque el Art. 51 la cuenta entre las residenciales.
    nombre: "Calle México (Triángulo Gran Avenida, ZU3)",
    punto: [-70.69559, -33.5794],
    zonaPRC: "ZU3",
    esperado: { cafeteria: true, oficina: true, jardin_infantil: "ambiguo", bar: "ambiguo" },
  },
  {
    // Calle Los Suspiros (La Campiña de Nos). Art. 64, zona ZU8: «comercio y servicios» y «Actividades productivas de tipo inofensivo» permitidos.
    nombre: "Calle Los Suspiros, La Campiña de Nos (ZU8)",
    punto: [-70.69002, -33.61794],
    zonaPRC: "ZU8",
    esperado: { panaderia: true, centro_medico: true, bar: false },
  },
  {
    // Terminal Subus Catemito (Av. Alessandri sur). Art. 65, zona ZU9: solo «deporte, seguridad, servicios, culto y cultura» y actividad productiva;
    // el comercio no está permitido → cafetería prohibida.
    nombre: "Terminal Subus Catemito (ZU9)",
    punto: [-70.71408, -33.61188],
    zonaPRC: "ZU9",
    esperado: { cafeteria: false, restaurante: false, oficina: true, gimnasio: true },
  },
  {
    // Sector Kume Newen, El Mariscal. D.S. 34/2017, art. 4, subzona ZU5-2: «En el uso equipamiento de clase comercio las discotecas, pub y ferias libres» prohibidos.
    nombre: "El Mariscal (subzona ZU5-2)",
    punto: [-70.68005, -33.60695],
    zonaPRC: "ZU5-2",
    esperado: { bar: false, gimnasio: true, cafeteria: true, botilleria: "ambiguo" },
  },
  {
    // Avenida Balmaceda (Población La Confraternidad). Art. 76, zona ZE1 (cementerios): solo «Equipamiento Cementerio y equipamiento complementario».
    nombre: "Avenida Balmaceda (ZE1 cementerio)",
    punto: [-70.67357, -33.59384],
    zonaPRC: "ZE1",
    esperado: { restaurante: false, oficina: false, jardin_infantil: false },
  },
  {
    // Hospital Parroquial de San Bernardo: zona ZE3 (interés comunal y conservación histórica). El Art. 78 remite a la normativa de la zona donde
    // está el predio → sin zonaPRC → ambiguo (DOM).
    nombre: "Hospital Parroquial (ZE3)",
    punto: [-70.6967552, -33.5924101],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", oficina: "ambiguo", gimnasio: "ambiguo" },
  },
];

describe("puntos de control en San Bernardo contra la ordenanza", () => {
  it("hay al menos 5 puntos de control", () => expect(PUNTOS.length).toBeGreaterThanOrEqual(5));

  it.each(PUNTOS)("$nombre", ({ punto, zonaPRC, esperado }) => {
    const zona = zonaEnPunto(punto, zonas);
    expect(zona, "el punto cae en algún polígono del PRC").toBeDefined();
    expect(zona!.zonaPRC).toBe(zonaPRC);
    for (const [giro, permitido] of Object.entries(esperado)) {
      const [r] = evaluar(perfil(giro), [zona!]);
      expect(r.permitido, `${giro} en ${zonaPRC ?? "sin zona"}`).toBe(permitido);
      if (permitido === "ambiguo") expect(r.razon).toContain("DOM");
      else if (zonaPRC) expect(r.articulo).toMatch(/^(Art\. \d+|D\.S\. 34\/2017)/);
    }
    const sello = calcularSello(punto, tabla, zonas);
    expect(sello.zonaPRC).toBe(zonaPRC ?? SIN_ZONA_PRC);
    for (const [giro, permitido] of Object.entries(esperado)) expect(sello.girosPermitidos.includes(giro)).toBe(permitido === true);
  });

  it("el filtro descarta y conserva zonas: el restaurante cambia entre el centro ZU1.2 (permitido) y la zona ZU9 (prohibido)", () => {
    const centro = zonaEnPunto([-70.699, -33.599], zonas)!;
    const zu9 = zonaEnPunto([-70.71408, -33.61188], zonas)!;
    const [a, b] = evaluar(perfil("restaurante"), [centro, zu9]);
    expect(a.permitido).toBe(true);
    expect(b.permitido).toBe(false);
    expect(b.puntaje).toBe(0);
  });
});
