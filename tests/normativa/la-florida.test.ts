// Normativa del PRC de La Florida (CUT 13110): valida data/normativa/la-florida/prc-usos.json y prc-zonas.geojson
// y contrasta puntos concretos de la comuna con el texto de la Ordenanza Local.
// Fuente: Ordenanza Local del PRC de La Florida, Texto Refundido septiembre 2016 (Departamento de Asesoría Urbana, SECPLA),
// con las Modificaciones N° 1 a 11. https://appx.laflorida.cl/transparencia/documentacion/Ordenanza_Local_Vigente_PRCLF.pdf
// La ordenanza expresa los usos por clase de equipamiento de la OGUC (art. 2.1.33) con una lista de actividades prohibidas por
// zona; el art. 19 entiende por prohibidas «las detalladas en cada tabla de Uso». Cada giro se clasificó en su clase OGUC.
// OJO: es un texto refundido por la propia municipalidad. La zona ZRM-DT y la modificación del sector María Cristina (2022) son
// posteriores y no están cargadas; plazas, zonas deportivas, de riesgo y de resguardo quedan sin zonaPRC → «ambiguo» → DOM.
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

const usosJson = leer("normativa", "la-florida", "prc-usos.json");
const usosProvidencia = leer("prc-usos.json");
const tabla = parsearTablaUsos(usosJson);
const geo = leer("normativa", "la-florida", "prc-zonas.geojson") as FeatureCollection<Polygon | MultiPolygon, Record<string, unknown>> & {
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
  comuna: z.literal("La Florida"),
  fuente: z.object({ nombre: z.string().min(1), detalle: z.string().optional(), url: z.string().url(), fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
});

const zonas: Zona[] = geo.features.map((f: Feature<Polygon | MultiPolygon, Record<string, unknown>>, i) => ({
  id: `la-florida-prc-${i}`,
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
  textoOriginal: "test La Florida",
});
const evaluar = crearEvaluadorNormativa(tabla);

describe("data/normativa/la-florida: esquemas", () => {
  it("prc-usos.json cumple TablaUsosSchema, es dato real y tiene los mismos giros que Providencia", () => {
    expect(TablaUsosSchema.safeParse(usosJson).success).toBe(true);
    expect(tabla.comuna).toBe("La Florida");
    expect(tabla.datoDeEjemplo).toBe(false);
    expect(tabla.giros).toEqual(usosProvidencia.giros);
  });

  it("cada zona tiene una regla por giro y cada regla cita el artículo 31 o 32 de la ordenanza", () => {
    for (const zona of tabla.zonas) {
      expect(zona.usos.map((u) => u.giro).sort(), zona.codigo).toEqual(tabla.giros.map((g) => g.codigo).sort());
      for (const u of zona.usos) {
        expect(u.articulo, `${u.giro} en ${zona.codigo}`).toMatch(/^Art\. 3[12] n° [\d.]+, zona /);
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
    expect(geo.features.length).toBe(468);
  });

  it("plazas, zonas deportivas, de riesgo, de infraestructura y ZRM-DT quedan sin zonaPRC (ambiguo, DOM)", () => {
    let sinZona = 0;
    for (const f of geo.features) {
      const m = String(f.properties.zonaMinvu);
      if (m === "PL" || m === "ZRM-DT" || /^(ED|RI|R-|PEDC)/.test(m)) {
        expect(f.properties.zonaPRC, m).toBeUndefined();
        sinZona++;
      }
    }
    expect(sinZona).toBeGreaterThan(200);
  });

  it("la manzana cívica, rotulada ESP-2 en la capa del MINVU, se asigna a ESP-1", () => {
    const civica = geo.features.filter((f) => String(f.properties.nombre).startsWith("ESP-1"));
    expect(civica).toHaveLength(1);
    expect(civica[0].properties.zonaMinvu).toBe("ESP-2");
    expect(civica[0].properties.zonaPRC).toBe("ESP-1");
  });
});

// Puntos de control. Coordenadas [lng, lat] de lugares reales de OpenStreetMap (o, donde se dice, un punto interior del polígono
// de la capa). Cada resultado esperado está comprobado contra el texto de la ordenanza (cita en el comentario).
type Esperado = Record<string, true | false | "ambiguo">;
const PUNTOS: { nombre: string; punto: [number, number]; zonaPRC: string | undefined; esperado: Esperado }[] = [
  {
    // Metro Rojas Magallanes. Art. 31 n° 5, zona U-EC1: Comercio con «Artículo 23» y actividades prohibidas «Sin prohibiciones»
    // (el art. 23 solo regula centros de servicio automotor y estaciones de servicio); Educación y Servicios «Sin prohibiciones».
    nombre: "Metro Rojas Magallanes",
    punto: [-70.5927, -33.53611],
    zonaPRC: "U-EC1",
    esperado: { restaurante: true, bar: true, botilleria: true, jardin_infantil: true, oficina: true },
  },
  {
    // Vivo Outlet La Florida. Art. 31 n° 3, zona U-Vev3: Comercio con «Artículo 23» y prohibidos «Discoteca, cabaret y Pub».
    // Un «bar» no se nombra pero «Pub» sí, y la ordenanza no los define → ambiguo. Botillería no se nombra → permitida.
    nombre: "Vivo Outlet (U-Vev3)",
    punto: [-70.5716, -33.53416],
    zonaPRC: "U-Vev3",
    esperado: { restaurante: true, cafeteria: true, bar: "ambiguo", botilleria: true, comercio_menor: true, gimnasio: true },
  },
  {
    // Sector Lo Cañas. Art. 31 n° 2, zona U-Vev2: entre los prohibidos de Comercio figuran «locales de venta exclusiva de bebidas
    // alcohólicas», «Grandes tiendas, supermercados» y «pub». Restaurantes y tiendas menores no se nombran.
    nombre: "Sector Lo Cañas (U-Vev2)",
    punto: [-70.54684, -33.51982],
    zonaPRC: "U-Vev2",
    esperado: { botilleria: false, restaurante: true, comercio_menor: true, bar: "ambiguo", veterinaria: true },
  },
  {
    // Mall Plaza Vespucio. Art. 32 n° 9, zona Z-AA+CM (9.4): «Todos los no señalados como prohibidos en el artículo 32, numeral 9,
    // letra B)»; esa letra prohíbe en Comercio discotecas, salas de baile, venta de vehículos y estacionamientos en superficie.
    nombre: "Mall Plaza Vespucio (Z-AA+CM)",
    punto: [-70.59773, -33.51756],
    zonaPRC: "Z-AA+CM",
    esperado: { restaurante: true, bar: true, comercio_menor: true, gimnasio: true, centro_medico: true },
  },
  {
    // Hospital Dra. Eloísa Díaz. Art. 32 n° 3.2, zona ESP-2: Equipamiento Salud con prohibidos «Clínica Veterinaria, cementerios y
    // crematorio»; la tabla no lista otros usos permitidos ni dice que se prohíban → ambiguo.
    nombre: "Hospital de La Florida (ESP-2)",
    punto: [-70.59869, -33.51421],
    zonaPRC: "ESP-2",
    esperado: { veterinaria: false, restaurante: "ambiguo", oficina: "ambiguo" },
  },
  {
    // Metro La Florida, frente a la manzana municipal. Art. 32 n° 3.1, zona ESP-1: Comercio «Sin restricciones» con prohibidos
    // «Compraventa de vehículos…, Discotecas y salas de baile». La capa MINVU la rotula ESP-2; su nombre dice ESP-1.
    nombre: "Manzana cívica (ESP-1)",
    punto: [-70.60062, -33.52042],
    zonaPRC: "ESP-1",
    esperado: { restaurante: true, bar: true, oficina: true, veterinaria: true },
  },
  {
    // Metro Bellavista de La Florida, bajo la Av. Vicuña Mackenna. Art. 32 n° 1.4, zona AV4 (Avenidas parque): permite áreas verdes,
    // deporte vecinal, esparcimiento al aire libre y dice «Se prohíben todos los usos no indicados como permitidos».
    nombre: "Metro Bellavista de La Florida (AV4)",
    punto: [-70.60003, -33.51952],
    zonaPRC: "AV4",
    esperado: { restaurante: false, comercio_menor: false, jardin_infantil: "ambiguo" },
  },
  {
    // Alto Macul. Art. 31 n° 6, zona U-EC3: igual que U-EC1 (Comercio «Sin prohibiciones»).
    nombre: "Alto Macul (U-EC3)",
    punto: [-70.53413, -33.51312],
    zonaPRC: "U-EC3",
    esperado: { bar: true, botilleria: true, panaderia: true },
  },
  {
    // Sector Vicente Valdés. Art. 32 n° 9.5, zona Z-AM: además de la letra B prohíbe «Terminales de transporte terrestre» y
    // «Edificios de estacionamientos»; los giros del demo no están entre ellos.
    nombre: "Sector Vicente Valdés (Z-AM)",
    punto: [-70.58765, -33.52712],
    zonaPRC: "Z-AM",
    esperado: { restaurante: true, jardin_infantil: true },
  },
  {
    // Congregación Salesiana, Lo Cañas (punto interior del polígono). Art. 32 n° 3.3, zona ESP-3: solo Culto y Cultura, Educación y
    // Áreas verdes, y «Se prohíben todos los usos no indicados como permitidos».
    nombre: "Congregación Salesiana (ESP-3)",
    punto: [-70.5531, -33.52368],
    zonaPRC: "ESP-3",
    esperado: { restaurante: false, jardin_infantil: true, oficina: "ambiguo" },
  },
  {
    // Precordillera (punto interior del polígono). Art. 32 n° 3.4, zona ESP-4: prohíbe en Comercio «restaurant», «bares, pub» y
    // «locales de venta exclusiva de bebidas alcohólicas».
    nombre: "Precordillera (ESP-4)",
    punto: [-70.53978, -33.52969],
    zonaPRC: "ESP-4",
    esperado: { restaurante: false, bar: false, botilleria: false, cafeteria: "ambiguo" },
  },
  {
    // Población Los Navíos: plaza (zona «PL»). La ordenanza solo las remite al art. 21 (espacio público) y no trae cuadro de usos
    // → sin zonaPRC → ambiguo (DOM).
    nombre: "Plaza (PL) en Los Navíos",
    punto: [-70.60952, -33.56605],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", comercio_menor: "ambiguo" },
  },
  {
    // Estadio Bicentenario Municipal (ED-6): zona deportiva sin cuadro cargado → ambiguo (DOM).
    nombre: "Estadio Bicentenario (ED-6)",
    punto: [-70.57815, -33.54069],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", gimnasio: "ambiguo" },
  },
];

describe("puntos de control en La Florida contra la ordenanza", () => {
  it("hay al menos 5 puntos de control", () => expect(PUNTOS.length).toBeGreaterThanOrEqual(5));

  it.each(PUNTOS)("$nombre", ({ punto, zonaPRC, esperado }) => {
    const zona = zonaEnPunto(punto, zonas);
    expect(zona, "el punto cae en algún polígono del PRC").toBeDefined();
    expect(zona!.zonaPRC).toBe(zonaPRC);
    for (const [giro, permitido] of Object.entries(esperado)) {
      const [r] = evaluar(perfil(giro), [zona!]);
      expect(r.permitido, `${giro} en ${zonaPRC ?? "sin zona"}`).toBe(permitido);
      if (permitido === "ambiguo") expect(r.razon).toContain("DOM");
      else if (zonaPRC) expect(r.articulo).toMatch(/^Art\. 3[12] n° [\d.]+, zona /);
    }
    const sello = calcularSello(punto, tabla, zonas);
    expect(sello.zonaPRC).toBe(zonaPRC ?? SIN_ZONA_PRC);
    for (const [giro, permitido] of Object.entries(esperado)) expect(sello.girosPermitidos.includes(giro)).toBe(permitido === true);
  });

  it("el filtro descarta y conserva zonas: la botillería cambia entre U-Vev3 (permitida) y U-Vev2 (prohibida)", () => {
    const uv3 = zonaEnPunto([-70.5716, -33.53416], zonas)!;
    const uv2 = zonaEnPunto([-70.54684, -33.51982], zonas)!;
    const [a, b] = evaluar(perfil("botilleria"), [uv3, uv2]);
    expect(a.permitido).toBe(true);
    expect(b.permitido).toBe(false);
    expect(b.puntaje).toBe(0);
  });
});
