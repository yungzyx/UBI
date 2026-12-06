// Normativa del PRC de Maipú (CUT 13119): valida data/normativa/maipu/prc-usos.json y prc-zonas.geojson
// y contrasta puntos concretos de la comuna con el texto de la Ordenanza Local.
// Fuente: Ordenanza Local del PRC de Maipú (D.A. 6.383 de 5-11-2004, D.O. 13-11-2004), art. 34 (zonas ZC, ZH y ZI) y
// art. 41 (zonas de uso especial), con las Modificaciones N°2 (D.A. 6.971/2012) y N°4 (D.A. 5.664/2024, D.O. 13-09-2024).
// https://www.transparenciamaipu.cl/wp-content/uploads/2022/08/1_Decreto_y_Ordenanza_PRC_Maipu.pdf
// OJO: no hay texto refundido oficial; la tabla es una reconstrucción. ZH-1, ZE-3, ZE-4, ZE-8, ZE-11, ZE-12 y las áreas
// de riesgo AR-* quedan sin zonaPRC → «ambiguo» → DOM.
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

const usosJson = leer("normativa", "maipu", "prc-usos.json");
const usosProvidencia = leer("prc-usos.json");
const tabla = parsearTablaUsos(usosJson);
const geo = leer("normativa", "maipu", "prc-zonas.geojson") as FeatureCollection<Polygon | MultiPolygon, Record<string, unknown>> & {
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
  comuna: z.literal("Maipú"),
  fuente: z.object({ nombre: z.string().min(1), detalle: z.string().optional(), url: z.string().url(), fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
});

const zonas: Zona[] = geo.features.map((f: Feature<Polygon | MultiPolygon, Record<string, unknown>>, i) => ({
  id: `maipu-prc-${i}`,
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
  textoOriginal: "test Maipú",
});
const evaluar = crearEvaluadorNormativa(tabla);

describe("data/normativa/maipu: esquemas", () => {
  it("prc-usos.json cumple TablaUsosSchema, es dato real y tiene los mismos giros que Providencia", () => {
    expect(TablaUsosSchema.safeParse(usosJson).success).toBe(true);
    expect(tabla.comuna).toBe("Maipú");
    expect(tabla.datoDeEjemplo).toBe(false);
    expect(tabla.giros).toEqual(usosProvidencia.giros);
  });

  it("cada zona tiene una regla por giro y cada regla cita el art. 34 o el art. 41 de la ordenanza", () => {
    for (const zona of tabla.zonas) {
      expect(zona.usos.map((u) => u.giro).sort(), zona.codigo).toEqual(tabla.giros.map((g) => g.codigo).sort());
      for (const u of zona.usos) {
        expect(u.articulo, `${u.giro} en ${zona.codigo}`).toMatch(/^Art\. (34|41), zona /);
        expect(u.razon, `${u.giro} en ${zona.codigo}`).toMatch(/«.+»/);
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
    expect(geo.features.length).toBeGreaterThan(700);
  });

  it("las zonas sin cuadro cargado (ZH-1, ZE-3, ZE-4, ZE-8, ZE-11, ZE-12 y AR-*) quedan sin zonaPRC (ambiguo, DOM)", () => {
    let sinZona = 0;
    for (const f of geo.features) {
      const m = String(f.properties.zonaMinvu);
      if (["ZH-1", "ZE-3", "ZE-4", "ZE-8", "ZE-11", "ZE-12"].includes(m) || m.startsWith("AR-")) {
        expect(f.properties.zonaPRC, m).toBeUndefined();
        sinZona++;
      }
    }
    expect(sinZona).toBeGreaterThan(500);
  });
});

// Puntos de control. Coordenadas [lng, lat] dentro de un polígono de la capa del MINVU (comprobado con zonaEnPunto).
// Cada resultado esperado está comprobado contra el cuadro de la zona (cita en el comentario).
type Esperado = Record<string, true | false | "ambiguo">;
const PUNTOS: { nombre: string; punto: [number, number]; zonaPRC: string | undefined; esperado: Esperado }[] = [
  {
    // Subcentro Av. 5 de Abril / Av. Pajaritos (centro de Maipú). Art. 34, ZC-2: Comercio «Solo escala básico, menor y
    // mediano» sin prohibir restaurantes ni bares; Salud y Servicios profesionales en todas las escalas. Educación prohíbe
    // «Sala cuna, jardín infantil, centro abierto … hacia Av. 5 de abril y Av. Pajaritos» (depende del frente) y Deporte
    // solo admite «escalas menor y mediano» (excluye el gimnasio básico) → ambiguo.
    nombre: "Subcentro Av. 5 de Abril / Av. Pajaritos (ZC-2)",
    punto: [-70.75964, -33.50986],
    zonaPRC: "ZC-2",
    esperado: { restaurante: true, bar: true, oficina: true, centro_medico: true, jardin_infantil: "ambiguo", gimnasio: "ambiguo" },
  },
  {
    // Centro Cívico. Art. 34, ZC-1: Comercio «Se prohíbe botillerías, … fuentes de soda, bar, pub …»; no nombra
    // «restaurante» ni cafetería (se asimilan a «fuentes de soda … y similares») → ambiguo; Salud «sólo … del sistema
    // público o municipal» → centro médico privado prohibido.
    nombre: "Centro Cívico (ZC-1)",
    punto: [-70.75502, -33.50881],
    zonaPRC: "ZC-1",
    esperado: { botilleria: false, bar: false, restaurante: "ambiguo", cafeteria: "ambiguo", centro_medico: false, oficina: true, jardin_infantil: true },
  },
  {
    // Zona mixta Comercio y Servicios. Art. 34, ZC-3: Comercio, Servicios, Salud, Deporte y Educación en «Todas las
    // escalas» o básico/menor/mediano, sin prohibir ninguno de los 12 giros.
    nombre: "Zona mixta Comercio y Servicios (ZC-3)",
    punto: [-70.75832, -33.51977],
    zonaPRC: "ZC-3",
    esperado: { restaurante: true, bar: true, botilleria: true, veterinaria: true, gimnasio: true, jardin_infantil: true },
  },
  {
    // Corredor de densidad alta Av. Pajaritos (norte). Art. 34, ZH-8: Comercio «Todas las escalas. Se prohíbe
    // distribución y venta de carbón y leña.»; Servicios, Salud, Deporte y Educación «Todas las escalas».
    nombre: "Corredor Av. Pajaritos (ZH-8)",
    punto: [-70.74589, -33.48102],
    zonaPRC: "ZH-8",
    esperado: { restaurante: true, panaderia: true, oficina: true, centro_medico: true, jardin_infantil: true },
  },
  {
    // Habitacional Maipú Norte (Villas Pehuén). Art. 34, ZH-6: Comercio «Solo escalas básico, menor y mediano»
    // (menor y mediano solo en vialidad estructurante); «Servicios profesionales, solo escala básico».
    nombre: "Maipú Norte, Villas Pehuén (ZH-6)",
    punto: [-70.76274, -33.48581],
    zonaPRC: "ZH-6",
    esperado: { restaurante: true, comercio_menor: true, oficina: true, centro_medico: true },
  },
  {
    // Maipú Centro Oriente. Art. 34, ZH-4: Comercio «Solo escalas básico, menor y mediano. Se prohíbe discotecas,
    // cabaret y boites»; «Servicios profesionales … solo se localizarán en vialidad estructurante del PRC» y «Talleres
    // se localizarán solo en vialidad estructurante del PRC» → oficina, peluquería y panadería (elaboración) ambiguo.
    nombre: "Maipú Centro Oriente (ZH-4)",
    punto: [-70.74686, -33.50114],
    zonaPRC: "ZH-4",
    esperado: { restaurante: true, bar: true, oficina: "ambiguo", servicios_personales: "ambiguo", panaderia: "ambiguo" },
  },
  {
    // Maipú Centro Antiguo. Art. 34, ZH-5: Comercio básico/menor/mediano sin prohibir los giros del demo; Servicios
    // profesionales y artesanales «todas las escalas».
    nombre: "Maipú Centro Antiguo (ZH-5)",
    punto: [-70.76786, -33.50078],
    zonaPRC: "ZH-5",
    esperado: { restaurante: true, servicios_personales: true, oficina: true, gimnasio: true },
  },
  {
    // Zona industrial. Art. 34, ZI-1: Comercio, Servicios y Deporte «Solo escalas menor, mediano y mayor» (deja fuera
    // la escala básico → ambiguo); Educación «Sólo establecimientos de formación técnico–profesional» (jardín infantil
    // prohibido); Salud «Sólo servicios de atención ambulatoria» (centro médico permitido).
    nombre: "Zona industrial (ZI-1)",
    punto: [-70.75006, -33.53259],
    zonaPRC: "ZI-1",
    esperado: { restaurante: "ambiguo", oficina: "ambiguo", jardin_infantil: false, centro_medico: true },
  },
  {
    // Equipamiento comunitario exclusivo. Art. 41, ZE-6: «Se permite … equipamiento de cualquier clase y escala,
    // … excepto estadios, medialuna, moteles, cabaret, boite; …».
    nombre: "Equipamiento comunitario exclusivo (ZE-6)",
    punto: [-70.76509, -33.51464],
    zonaPRC: "ZE-6",
    esperado: { restaurante: true, jardin_infantil: true, veterinaria: true },
  },
  {
    // Equipamiento recreacional y deportivo. Art. 41, ZE-2: deporte «incluido centro de eventos, restaurante» como
    // complemento (→ ambiguo) y, hasta el 20% del predio, solo salud, educación, cultura y seguridad; bares y comercio
    // no se nombran → prohibidos.
    nombre: "Equipamiento recreacional y deportivo (ZE-2)",
    punto: [-70.74832, -33.50844],
    zonaPRC: "ZE-2",
    esperado: { restaurante: "ambiguo", gimnasio: "ambiguo", bar: false, comercio_menor: false, jardin_infantil: "ambiguo" },
  },
  {
    // Zona habitacional ZH-3 (Ciudad Satélite). Art. 34, ZH-3: «Servicios profesionales: todas las escalas.
    // localizados en vías de 20 o mas metros» → oficina ambiguo; Comercio básico/menor/mediano sin prohibir restaurantes.
    nombre: "Ciudad Satélite (ZH-3)",
    punto: [-70.76835, -33.54477],
    zonaPRC: "ZH-3",
    esperado: { restaurante: true, oficina: "ambiguo", servicios_personales: true },
  },
  {
    // Área verde comunal ZE-8: su fila remite a los arts. 2.1.30 y 2.1.31 de la OGUC (Modificación N°2); no se cargó → ambiguo.
    nombre: "Área verde comunal (ZE-8, sin zonaPRC)",
    punto: [-70.74537, -33.49677],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", comercio_menor: "ambiguo", gimnasio: "ambiguo" },
  },
  {
    // Santa Ana de Chena (ZH-1): el cuadro del art. 34 está impreso con filas superpuestas en el PDF oficial y no se pudo
    // leer con certeza → sin zonaPRC → ambiguo.
    nombre: "Santa Ana de Chena (ZH-1, sin zonaPRC)",
    punto: [-70.7707, -33.55916],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", cafeteria: "ambiguo" },
  },
  {
    // Área de restricción AR-4 (terminales y plantas de combustible, art. 47): rige el PRMS art. 8.2.2.2 → sin zonaPRC → ambiguo.
    nombre: "Área de restricción AR-4 (sin zonaPRC)",
    punto: [-70.75856, -33.54141],
    zonaPRC: undefined,
    esperado: { restaurante: "ambiguo", oficina: "ambiguo" },
  },
];

describe("puntos de control en Maipú contra la ordenanza", () => {
  it("hay al menos 5 puntos de control", () => expect(PUNTOS.length).toBeGreaterThanOrEqual(5));

  it.each(PUNTOS)("$nombre", ({ punto, zonaPRC, esperado }) => {
    const zona = zonaEnPunto(punto, zonas);
    expect(zona, "el punto cae en algún polígono del PRC").toBeDefined();
    expect(zona!.zonaPRC).toBe(zonaPRC);
    for (const [giro, permitido] of Object.entries(esperado)) {
      const [r] = evaluar(perfil(giro), [zona!]);
      expect(r.permitido, `${giro} en ${zonaPRC ?? "sin zona"}`).toBe(permitido);
      if (permitido === "ambiguo") expect(r.razon).toContain("DOM");
      else if (zonaPRC) expect(r.articulo).toMatch(/^Art\. (34|41), zona /);
    }
    const sello = calcularSello(punto, tabla, zonas);
    expect(sello.zonaPRC).toBe(zonaPRC ?? SIN_ZONA_PRC);
    for (const [giro, permitido] of Object.entries(esperado)) expect(sello.girosPermitidos.includes(giro)).toBe(permitido === true);
  });

  it("el filtro descarta y conserva zonas: la botillería cambia entre ZC-3 (permitida) y ZC-1 (prohibida)", () => {
    const zc3 = zonaEnPunto([-70.75832, -33.51977], zonas)!;
    const zc1 = zonaEnPunto([-70.75502, -33.50881], zonas)!;
    const [a, b] = evaluar(perfil("botilleria"), [zc3, zc1]);
    expect(a.permitido).toBe(true);
    expect(b.permitido).toBe(false);
    expect(b.puntaje).toBe(0);
  });
});
