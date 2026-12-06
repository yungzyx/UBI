import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Perfil, Zona } from "@/lib/types";
import { zonasMock } from "@/lib/mock";
import {
  crearEvaluadorCosto,
  datosCosto,
  datosCostoAvisos,
  evaluarCosto,
  PUNTAJE_NEUTRO,
  type DatosCosto,
} from "@/lib/evaluadores";
import { referenciasDesdeAvisos, referenciasDesdeCroma, type RolCroma } from "../../scripts/datos/costo";

const fecha = "2026-12-05";

function cuadrado(id: string, lng: number, lat: number, lado = 0.002): Zona {
  const h = lado / 2;
  return {
    id,
    geometria: {
      type: "Polygon",
      coordinates: [[[lng - h, lat - h], [lng + h, lat - h], [lng + h, lat + h], [lng - h, lat + h], [lng - h, lat - h]]],
    },
    centroide: [lng, lat],
  };
}

const barata = cuadrado("barata", -70.6, -33.42);
const cara = cuadrado("cara", -70.58, -33.42);
const media = cuadrado("media", -70.56, -33.42);
const lejana = cuadrado("lejana", -70.5, -33.5);

const datosArriendo: DatosCosto = {
  tipo: "arriendo",
  descripcion: "Arriendo mensual por m² de los avisos",
  unidad: "CLP/m² al mes",
  datoDeEjemplo: true,
  fuente: { nombre: "Avisos de prueba", fecha },
  superficieReferenciaM2: 100,
  puntos: [
    { id: "a1", coordenadas: [-70.6, -33.42], valorM2: 10000 },
    { id: "a2", coordenadas: [-70.6005, -33.4202], valorM2: 12000 },
    { id: "a3", coordenadas: [-70.58, -33.42], valorM2: 30000 },
    { id: "a4", coordenadas: [-70.56, -33.42], valorM2: 20000 },
  ],
};

const perfil: Perfil = {
  giro: "restaurante",
  descripcionGiro: "Restaurante",
  publicoObjetivo: ["adultos_jovenes"],
  pesos: { demanda: 0.25, competencia: 0.25, costo: 0.25, accesibilidad: 0.25 },
  textoOriginal: "Quiero abrir un restaurante",
};

const zonas = [barata, cara, media, lejana];
const porZona = (rs: ReturnType<typeof evaluarCosto>) => Object.fromEntries(rs.map((r) => [r.zona, r]));

describe("evaluador de Costo", () => {
  it("entrega un resultado de costo por zona, con puntaje entre 0 y 100", () => {
    const rs = crearEvaluadorCosto(datosArriendo)(perfil, zonas);
    expect(rs.map((r) => r.zona)).toEqual(zonas.map((z) => z.id));
    for (const r of rs) {
      expect(r.dimension).toBe("costo");
      expect(r.puntaje).toBeGreaterThanOrEqual(0);
      expect(r.puntaje).toBeLessThanOrEqual(100);
      expect(r.fuente).toEqual([datosArriendo.fuente]);
      expect(r.evidencia.length).toBeGreaterThan(0);
    }
  });

  it("da más puntaje a la zona más barata (min-max sobre todos los puntos de la comuna)", () => {
    const r = porZona(crearEvaluadorCosto(datosArriendo)(perfil, zonas));
    expect(r.barata.puntaje).toBe(95);
    expect(r.barata.evidencia[0].valor).toBe(11000);
    expect(r.media.puntaje).toBe(50);
    expect(r.cara.puntaje).toBe(0);
  });

  it("el puntaje de una zona no depende de qué otras zonas se evalúan", () => {
    const sola = crearEvaluadorCosto(datosArriendo)(perfil, [media]);
    expect(sola[0].puntaje).toBe(50);
  });

  it("deja neutra la zona sin referencias cercanas y lo dice en la evidencia", () => {
    const r = porZona(crearEvaluadorCosto(datosArriendo)(perfil, zonas)).lejana;
    expect(r.puntaje).toBe(PUNTAJE_NEUTRO);
    expect(r.evidencia).toHaveLength(1);
    expect(r.evidencia[0].valor).toBe("sin dato");
    expect(r.evidencia[0].dato).toContain("sin referencias");
  });

  it("marca la evidencia de los avisos como dato de ejemplo", () => {
    for (const r of crearEvaluadorCosto(datosArriendo)(perfil, zonas)) {
      for (const e of r.evidencia) expect(e.dato).toContain("dato de ejemplo");
    }
  });

  it("toma referencias dentro del radio aunque estén fuera del polígono", () => {
    const chica = cuadrado("chica", -70.603, -33.42, 0.0005);
    expect(crearEvaluadorCosto(datosArriendo)(perfil, [chica])[0].evidencia[0].valor).toBe(11000);
    expect(crearEvaluadorCosto(datosArriendo, 100)(perfil, [chica])[0].puntaje).toBe(PUNTAJE_NEUTRO);
  });

  it("con presupuesto, castiga en línea recta lo que excede hasta el doble", () => {
    const conPresupuesto = { ...perfil, presupuestoArriendoMensualCLP: 2_000_000 };
    const r = porZona(crearEvaluadorCosto(datosArriendo)(conPresupuesto, zonas));
    expect(r.barata.puntaje).toBe(Math.round(0.5 * 95 + 0.5 * 100));
    expect(r.media.puntaje).toBe(Math.round(0.5 * 50 + 0.5 * 100));
    expect(r.cara.puntaje).toBe(Math.round(0.5 * 0 + 0.5 * 50));
    expect(r.cara.evidencia[1]).toMatchObject({ valor: 3_000_000, unidad: "CLP/mes" });
  });

  it("usa la superficie mínima del perfil para estimar el arriendo", () => {
    const p = { ...perfil, presupuestoArriendoMensualCLP: 2_000_000, superficieMinM2: 200 };
    const r = porZona(crearEvaluadorCosto(datosArriendo)(p, zonas));
    expect(r.media.evidencia[1].valor).toBe(4_000_000);
    expect(r.media.puntaje).toBe(25);
  });

  it("con avalúo SII no compara contra el presupuesto de arriendo", () => {
    const avaluo: DatosCosto = { ...datosArriendo, tipo: "avaluo", datoDeEjemplo: false, superficieReferenciaM2: undefined };
    const p = { ...perfil, presupuestoArriendoMensualCLP: 100 };
    const r = porZona(crearEvaluadorCosto(avaluo)(p, zonas));
    expect(r.barata.puntaje).toBe(95);
    expect(r.barata.evidencia[1].valor).toBe("sin dato");
    expect(r.barata.evidencia[0].dato).not.toContain("dato de ejemplo");
  });
});

describe("evaluador de Costo con varias fuentes", () => {
  const sii: DatosCosto = {
    tipo: "avaluo",
    descripcion: "Valor unitario del suelo",
    unidad: "CLP/m² de terreno",
    datoDeEjemplo: false,
    fuente: { nombre: "SII de prueba", fecha },
    puntos: [
      { id: "r1", coordenadas: [-70.58, -33.42], valorM2: 500000 },
      { id: "r2", coordenadas: [-70.56, -33.42], valorM2: 700000 },
    ],
  };
  const evaluar = crearEvaluadorCosto([sii, datosArriendo]);

  it("usa la primera fuente con referencias cerca y cae a la siguiente si no hay", () => {
    const r = porZona(evaluar(perfil, zonas));
    expect(r.cara).toMatchObject({ puntaje: 100, fuente: [sii.fuente] });
    expect(r.media).toMatchObject({ puntaje: 0, fuente: [sii.fuente] });
    expect(r.barata).toMatchObject({ puntaje: 95, fuente: [datosArriendo.fuente] });
    expect(r.barata.evidencia[0].dato).toContain("dato de ejemplo");
  });

  it("sin referencias en ninguna fuente queda neutra y lo dice por cada fuente", () => {
    const r = porZona(evaluar(perfil, zonas)).lejana;
    expect(r.puntaje).toBe(PUNTAJE_NEUTRO);
    expect(r.evidencia.map((e) => e.valor)).toEqual(["sin dato", "sin dato"]);
    expect(r.fuente).toEqual([sii.fuente, datosArriendo.fuente]);
  });
});

describe("scripts/datos/costo.ts", () => {
  it("convierte avisos (GeoJSON o arreglo) en arriendo por m²", () => {
    const aviso = { id: "x", superficieM2: 50, precioArriendoMensualCLP: 1_000_000 };
    const fc = { type: "FeatureCollection", features: [{ geometry: { coordinates: [-70.6, -33.4] }, properties: aviso }] };
    const d = referenciasDesdeAvisos(fc, "data/avisos.geojson", fecha);
    expect(d).toMatchObject({ tipo: "arriendo", datoDeEjemplo: true, superficieReferenciaM2: 50 });
    expect(d.puntos).toEqual([{ id: "x", coordenadas: [-70.6, -33.4], valorM2: 20000 }]);
    expect(referenciasDesdeAvisos([{ ...aviso, coordenadas: [-70.6, -33.4] }], "mock", fecha).puntos).toEqual(d.puntos);
  });

  it("convierte roles de Croma en valor unitario por m² y descarta los sin dato", () => {
    const base: RolCroma = { rol: "15103-1-1", manzana: 1, predio: 1, encontrado: true, lat: -33.43, lng: -70.61, valorUnitarioM2: 350000, areaHomogenea: "HCA001", periodo: "SEGUNDO SEMESTRE DE 2026", consultado: fecha };
    const d = referenciasDesdeCroma([base, { ...base, rol: "15103-2-1", encontrado: false }, { ...base, rol: "15103-3-1", valorUnitarioM2: null, areaHomogenea: null }], fecha);
    expect(d).toMatchObject({ tipo: "avaluo", datoDeEjemplo: false, fuente: { nombre: "SII Mapas vía Croma", fecha } });
    expect(d.puntos).toEqual([{ id: "rol 15103-1-1", coordenadas: [-70.61, -33.43], valorM2: 350000, detalle: "HCA001" }]);
  });

  it("completa el valor unitario nulo con el de otro rol de la misma área homogénea", () => {
    const base: RolCroma = { rol: "15103-1-1", manzana: 1, predio: 1, encontrado: true, lat: -33.43, lng: -70.61, valorUnitarioM2: 350000, areaHomogenea: "HCA001", consultado: fecha };
    const d = referenciasDesdeCroma([base, { ...base, rol: "15103-4-1", valorUnitarioM2: null }, { ...base, rol: "15103-5-1", valorUnitarioM2: null, areaHomogenea: "OTRA" }], fecha);
    expect(d.puntos.map((p) => [p.id, p.valorM2])).toEqual([["rol 15103-1-1", 350000], ["rol 15103-4-1", 350000]]);
  });
});

describe("data/costo/referencias.json y referencias-avisos.json", () => {
  const fuente = z.strictObject({ nombre: z.string().min(1), detalle: z.string().optional(), url: z.string().optional(), fecha: z.iso.date() });
  const esquema = z.strictObject({
    tipo: z.enum(["arriendo", "avaluo"]),
    descripcion: z.string().min(1),
    unidad: z.string().min(1),
    datoDeEjemplo: z.boolean(),
    fuente,
    superficieReferenciaM2: z.number().positive().optional(),
    puntos: z.array(z.strictObject({ id: z.string().min(1), coordenadas: z.tuple([z.number(), z.number()]), valorM2: z.number().positive(), detalle: z.string().optional() })).min(1),
  });

  it("cumplen el esquema: SII vía Croma como principal y avisos marcados como dato de ejemplo", () => {
    expect(esquema.parse(datosCosto)).toMatchObject({ tipo: "avaluo", datoDeEjemplo: false, fuente: { nombre: "SII Mapas vía Croma" } });
    expect(esquema.parse(datosCostoAvisos)).toMatchObject({ tipo: "arriendo", datoDeEjemplo: true });
  });

  it("el evaluador por defecto corre sobre cualquier Zona[]", () => {
    const rs = evaluarCosto(perfil, zonasMock);
    expect(rs).toHaveLength(zonasMock.length);
    for (const r of rs) expect(r.puntaje).toBeGreaterThanOrEqual(0);
  });
});
