// Normativa del PRC de Las Condes (CUT 13114): valida data/normativa/las-condes/prc-usos.json y prc-zonas.geojson
// y contrasta puntos concretos de la comuna con el texto de la Ordenanza Local.
// Fuente: Ordenanza Local del PRC de Las Condes (Res. 8/95 GORE RM, D.O. 13-06-1995), art. 40 «Zonas de uso de suelo»,
// con los cuadros de cada zona por categoría de vía (decretos alcaldicios seccionales 2004) y las enmiendas de la
// Modificación N° 8 (D.A. 729/2011). https://transparencia.lascondes.cl/transparencia/plan_regulador.html
// OJO: la tabla es una reconstrucción del texto (no hay refundido oficial confirmado) y solo carga 9 zonas de uso;
// las Zonas Especiales (UEe1 a UEe5) y las áreas verdes quedan sin zonaPRC → «ambiguo» → DOM.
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

const usosJson = leer("normativa", "las-condes", "prc-usos.json");
const usosProvidencia = leer("prc-usos.json");
const tabla = parsearTablaUsos(usosJson);
const geo = leer("normativa", "las-condes", "prc-zonas.geojson") as FeatureCollection<Polygon | MultiPolygon, Record<string, unknown>> & {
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
  comuna: z.literal("Las Condes"),
  fuente: z.object({ nombre: z.string().min(1), detalle: z.string().optional(), url: z.string().url(), fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
});

const zonas: Zona[] = geo.features.map((f: Feature<Polygon | MultiPolygon, Record<string, unknown>>, i) => ({
  id: `las-condes-prc-${i}`,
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
  textoOriginal: "test Las Condes",
});
const evaluar = crearEvaluadorNormativa(tabla);

describe("data/normativa/las-condes: esquemas", () => {
  it("prc-usos.json cumple TablaUsosSchema, es dato real y tiene los mismos giros que Providencia", () => {
    expect(TablaUsosSchema.safeParse(usosJson).success).toBe(true);
    expect(tabla.comuna).toBe("Las Condes");
    expect(tabla.datoDeEjemplo).toBe(false);
    expect(tabla.giros).toEqual(usosProvidencia.giros);
  });

  it("cada zona tiene una regla por giro y cada regla cita el art. 40 de la ordenanza", () => {
    for (const zona of tabla.zonas) {
      expect(zona.usos.map((u) => u.giro).sort(), zona.codigo).toEqual(tabla.giros.map((g) => g.codigo).sort());
      for (const u of zona.usos) {
        expect(u.articulo, `${u.giro} en ${zona.codigo}`).toMatch(/^Art\. 40, zona U-/);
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
    expect(geo.features.length).toBeGreaterThan(300);
  });

  it("las zonas especiales (UEe*) y las áreas verdes quedan sin zonaPRC (ambiguo, DOM)", () => {
    let sinZona = 0;
    for (const f of geo.features) {
      const m = String(f.properties.zonaMinvu);
      if (/^UEe\d/.test(m) || m.startsWith("AV")) {
        expect(f.properties.zonaPRC, m).toBeUndefined();
        sinZona++;
      }
    }
    expect(sinZona).toBeGreaterThan(0);
  });
});

// Puntos de control. Coordenadas [lng, lat]; el sector es el del lugar de OpenStreetMap más cercano
// (data/demo-cache/lugares-las-condes.json). Cada resultado esperado está comprobado contra el art. 40 (cita en el comentario).
type Esperado = Record<string, true | false | "ambiguo">;
const PUNTOS: { nombre: string; punto: [number, number]; zonaPRC: string | undefined; esperado: Esperado }[] = [
  {
    // Sector Metro El Golf. Art. 40, zona U-C2 (D.A. 4.475/2004): «Supermercados. Grandes Tiendas. Restaurantes.
    // Discotecas.» y, en Servicios Artesanales, «Panaderias y pastelerias» y «Clínicas Veterinarias (sólo consultas)».
    // Un «bar» no se nombra (solo «Discotecas») → ambiguo.
    nombre: "Sector Metro El Golf",
    punto: [-70.5937, -33.4163],
    zonaPRC: "U-C2",
    esperado: { restaurante: true, panaderia: true, veterinaria: true, bar: "ambiguo" },
  },
  {
    // Sector Barrio La Capitanía / Av. Apoquindo. Misma zona U-C2: restaurantes y oficinas permitidos (Mod. 8, letra k6).
    nombre: "Sector Barrio La Capitanía",
    punto: [-70.57393, -33.41152],
    zonaPRC: "U-C2",
    esperado: { restaurante: true, oficina: true, botilleria: "ambiguo" },
  },
  {
    // Sector Av. Colón con Av. Manquehue (cerca de Los Descubridores). Art. 40, zona U-V2 (D.A. 4.485/2004): en Comercio
    // solo «Locales Comerciales»; el restaurante no se nombra y el cuadro cierra con «NO MENCIONADOS SE ENTIENDEN COMO
    // PROHIBIDOS». Los «Locales Comerciales» exigen conjuntos de 5.000 m² (en Av. Colón, solo cambio de destino) → ambiguo.
    nombre: "Av. Colón con Av. Manquehue",
    punto: [-70.5683, -33.4175],
    zonaPRC: "U-V2",
    esperado: { restaurante: false, comercio_menor: "ambiguo", centro_medico: true },
  },
  {
    // Barrio Rotonda Atenas. Art. 40, zona U-C1 (D.A. 4.474/2004): «Fuentes de Soda. Supermercados. Grandes Tiendas.»
    // más «Cafeterías.» (Mod. 8, letra j4) y «Oficinas sin afluencia de público» (Mod. 8, letras j6 y j7). Un «bar» no se nombra.
    nombre: "Barrio Rotonda Atenas",
    punto: [-70.55338, -33.41826],
    zonaPRC: "U-C1",
    esperado: { cafeteria: true, oficina: true, bar: "ambiguo" },
  },
  {
    // Sector Colón Oriente. Art. 40, zona U-C3 (D.A. 4.476/2004): los «Locales Comerciales.» solo «Como uso
    // complementario a la vivienda, máximo 70 m² por predio» → ambiguo; «Oficinas» sí (Mod. 8, letras l5 y l7).
    nombre: "Sector Colón Oriente",
    punto: [-70.53555, -33.41829],
    zonaPRC: "U-C3",
    esperado: { comercio_menor: "ambiguo", oficina: true, cafeteria: true },
  },
  {
    // Sector Barrio Parque Araucano, vías troncal/expresa. Art. 40, zona U-VO (D.A. 4.482/2004): «Locales Comerciales»
    // y, por la Mod. 8 (letra i4), «Cafeterías, Gelaterías y similares» solo en vía troncal y expresa; restaurante no se nombra.
    nombre: "Sector Barrio Parque Araucano",
    punto: [-70.58378, -33.40788],
    zonaPRC: "U-VO",
    esperado: { cafeteria: true, restaurante: false },
  },
  {
    // Sector Barrio El Pillán. Art. 40, zona U-V1 (D.A. 4.484/2004): «Parvularios Jardines Infantiles.» solo en locales
    // de escala básica y máx. 290 m²; restaurantes no se nombran → prohibido (NO MENCIONADOS SE ENTIENDEN COMO PROHIBIDOS).
    nombre: "Sector Barrio El Pillán",
    punto: [-70.55848, -33.42495],
    zonaPRC: "U-V1",
    esperado: { jardin_infantil: true, restaurante: false },
  },
  {
    // Sector Los Dominicos. Art. 40, zona U-V (D.A. 4.483/2004): solo vivienda, «Locales comerciales» y servicios
    // artesanales; sin Educación ni Servicios (oficinas) → prohibidos.
    nombre: "Sector Los Dominicos",
    punto: [-70.5112, -33.4083],
    zonaPRC: "U-V",
    esperado: { restaurante: false, jardin_infantil: false, oficina: false },
  },
  {
    // Sector Condominio Los Bellotos (oriente). Art. 40, zona U-M (D.A. 4.480/2004): restaurantes no nombrados, solo
    // dentro de centros comerciales (art. 40, inciso de la Mod. 8) → ambiguo; «Parvulario. Jardines Infantiles.» sí.
    nombre: "Sector Condominio Los Bellotos",
    punto: [-70.50575, -33.4052],
    zonaPRC: "U-M",
    esperado: { restaurante: "ambiguo", jardin_infantil: true },
  },
  {
    // Sector Parque Araucano: la capa lo marca zona especial UEe3 (Zona Especial, edificación Ee3). La tabla no carga los
    // cuadros de las zonas especiales → sin zonaPRC → ambiguo (DOM).
    nombre: "Parque Araucano (zona especial UEe3)",
    punto: [-70.5733, -33.4015],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", comercio_menor: "ambiguo", gimnasio: "ambiguo" },
  },
  {
    // Mall Parque Arauco: la capa lo marca zona especial UEe1 (edificación Ee1), sin cuadro cargado → ambiguo (DOM).
    nombre: "Mall Parque Arauco (zona especial UEe1)",
    punto: [-70.5777, -33.4017],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", cafeteria: "ambiguo" },
  },
];

describe("puntos de control en Las Condes contra la ordenanza", () => {
  it("hay al menos 5 puntos de control", () => expect(PUNTOS.length).toBeGreaterThanOrEqual(5));

  it.each(PUNTOS)("$nombre", ({ punto, zonaPRC, esperado }) => {
    const zona = zonaEnPunto(punto, zonas);
    expect(zona, "el punto cae en algún polígono del PRC").toBeDefined();
    expect(zona!.zonaPRC).toBe(zonaPRC);
    for (const [giro, permitido] of Object.entries(esperado)) {
      const [r] = evaluar(perfil(giro), [zona!]);
      expect(r.permitido, `${giro} en ${zonaPRC ?? "sin zona"}`).toBe(permitido);
      if (permitido === "ambiguo") expect(r.razon).toContain("DOM");
      else if (zonaPRC) expect(r.articulo).toMatch(/^Art\. 40, zona U-/);
    }
    const sello = calcularSello(punto, tabla, zonas);
    expect(sello.zonaPRC).toBe(zonaPRC ?? SIN_ZONA_PRC);
    for (const [giro, permitido] of Object.entries(esperado)) expect(sello.girosPermitidos.includes(giro)).toBe(permitido === true);
  });

  it("el filtro descarta y conserva zonas: el restaurante cambia entre U-C2 (permitido) y U-V2 (prohibido)", () => {
    const uc2 = zonaEnPunto([-70.5937, -33.4163], zonas)!;
    const uv2 = zonaEnPunto([-70.5683, -33.4175], zonas)!;
    const [a, b] = evaluar(perfil("restaurante"), [uc2, uv2]);
    expect(a.permitido).toBe(true);
    expect(b.permitido).toBe(false);
    expect(b.puntaje).toBe(0);
  });
});
