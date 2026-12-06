import { describe, expect, it } from "vitest";
import type { Aviso, Zona } from "@/lib/types";
import { construirAvisosConSello } from "@/components/marketplace/avisos";
import { parsearAvisosGeojson } from "@/components/marketplace/avisosGeojson";
import { readFileSync } from "node:fs";
import { calcularSello, tablaUsos } from "@/lib/normativa";
import { asignarZona, parsearZonasGeojson } from "@/components/marketplace/zonas";
import { avisosMock, zonasMock } from "@/lib/mock";

function cuadrado(id: string, zonaPRC: string, lng: number, lat: number): Zona {
  const d = 0.01;
  return {
    id,
    zonaPRC,
    centroide: [lng + d / 2, lat + d / 2],
    geometria: {
      type: "Polygon",
      coordinates: [[[lng, lat], [lng + d, lat], [lng + d, lat + d], [lng, lat + d], [lng, lat]]],
    },
  };
}

const zonas = [cuadrado("z-comercial", "UpEC", -70.62, -33.47), cuadrado("z-residencial", "UR", -70.6, -33.47)];

function aviso(id: string, coordenadas: [number, number], precio: number, superficie: number): Aviso {
  return {
    id,
    direccion: `Calle ${id}`,
    coordenadas,
    superficieM2: superficie,
    precioArriendoMensualCLP: precio,
    usoActual: "Local comercial",
    fotos: [],
    contacto: "contacto@ejemplo.cl",
    datoDeEjemplo: true,
  };
}

describe("asignarZona", () => {
  it("asigna la zona cuyo polígono contiene el punto", () => {
    expect(asignarZona([-70.615, -33.465], zonas)?.id).toBe("z-comercial");
    expect(asignarZona([-70.595, -33.465], zonas)?.id).toBe("z-residencial");
  });
  it("no asigna zona a un punto fuera de todas", () => {
    expect(asignarZona([-70.5, -33.3], zonas)).toBeUndefined();
  });
  it("ubica cada aviso mock en la zona que declara", () => {
    for (const a of avisosMock) expect(asignarZona(a.coordenadas, zonasMock)?.id).toBe(a.zona);
  });
});

describe("construirAvisosConSello", () => {
  const avisos = [
    aviso("caro", [-70.615, -33.465], 2_000_000, 80),
    aviso("ideal", [-70.612, -33.462], 1_200_000, 90),
    aviso("prohibido", [-70.595, -33.465], 900_000, 100),
    aviso("fuera", [-70.5, -33.3], 900_000, 100),
  ];
  const perfil = { presupuestoArriendoMensualCLP: 1_600_000, superficieMinM2: 60 };

  it("ordena por calce descendente, con el Sello y la zona de cada aviso", () => {
    const r = construirAvisosConSello(avisos, zonas, { giro: "restaurante", perfil });
    expect(r.map((a) => [a.id, a.zona, a.calce])).toEqual([
      ["ideal", "z-comercial", 100],
      ["caro", "z-comercial", 75],
      ["prohibido", "z-residencial", 0],
    ]);
    expect(r[0].sello.girosPermitidos).toContain("restaurante");
    expect(r[2].sello.girosPermitidos).not.toContain("restaurante");
    expect(r[2].sello.zonaPRC).toBe("UR");
    expect(r[2].sello.fuente.nombre).toMatch(/Providencia/);
    for (const a of r) expect(a.sello.advertencia).toBe("La confirmación final corresponde a la DOM");
  });

  it("filtra por las zonas pedidas", () => {
    const r = construirAvisosConSello(avisos, zonas, { giro: "restaurante", zonas: ["z-residencial"], perfil });
    expect(r.map((a) => a.id)).toEqual(["prohibido"]);
  });

  it("con radio incluye los avisos cercanos a las zonas pedidas", () => {
    // Los avisos comerciales quedan a ~1,6–1,9 km del centroide residencial: 800 m no alcanza, 2.500 m sí.
    const ids = (radioM: number) =>
      construirAvisosConSello(avisos, zonas, { giro: "restaurante", zonas: ["z-residencial"], radioM, perfil }).map((a) => a.id);
    expect(ids(800)).toEqual(["prohibido"]);
    expect(ids(2500).sort()).toEqual(["caro", "ideal", "prohibido"]);
  });
});

describe("Sello por zona PRC del predio", () => {
  it("usa la zona PRC del aviso antes que la de la zona de análisis", () => {
    const avisos = [{ ...aviso("predio", [-70.615, -33.465], 1_000_000, 80), zonaPRC: "UpR y Er" }];
    const [r] = construirAvisosConSello(avisos, zonas, { giro: "restaurante" });
    expect(r.zona).toBe("z-comercial");
    expect(r.sello.zonaPRC).toBe("UpR y Er");
    expect(r.calce).toBe(0);
  });
});

describe("parsearZonasGeojson", () => {
  it("lee id, zona PRC y calcula el centroide si falta", () => {
    const [z] = parsearZonasGeojson({
      type: "FeatureCollection",
      features: [{ type: "Feature", properties: { id: "m-1", zonaPRC: "UpEC", otra: 1 }, geometry: zonas[0].geometria }],
    });
    expect(z.id).toBe("m-1");
    expect(z.zonaPRC).toBe("UpEC");
    expect(z.centroide[0]).toBeCloseTo(-70.615);
    expect(z.centroide[1]).toBeCloseTo(-33.465);
  });
});

describe("data/avisos.geojson", () => {
  const avisos = parsearAvisosGeojson(JSON.parse(readFileSync("data/avisos.geojson", "utf8")));

  it("trae entre 10 y 20 avisos únicos marcados como dato de ejemplo", () => {
    expect(avisos.length).toBeGreaterThanOrEqual(10);
    expect(avisos.length).toBeLessThanOrEqual(20);
    expect(new Set(avisos.map((a) => a.id)).size).toBe(avisos.length);
    for (const a of avisos) {
      expect(a.datoDeEjemplo).toBe(true);
      expect(a.zonaPRC).toBeTruthy();
    }
  });

  it("deja 2 o 3 avisos con Sello negativo para restaurante y el resto positivo", () => {
    const negativos = avisos.filter((a) => !calcularSello({ zonaPRC: a.zonaPRC }, tablaUsos).girosPermitidos.includes("restaurante"));
    expect(negativos.length).toBeGreaterThanOrEqual(2);
    expect(negativos.length).toBeLessThanOrEqual(3);
  });
});

describe("locales de ejemplo en zonas sin avisos", () => {
  const avisos = [aviso("ideal", [-70.612, -33.462], 1_200_000, 90)];

  it("agrega un local de ejemplo en cada zona pedida sin avisos, marcado como tal", () => {
    const r = construirAvisosConSello(avisos, zonas, { giro: "restaurante", zonas: ["z-comercial", "z-residencial"] });
    expect(r.map((a) => a.id).sort()).toEqual(["ejemplo-z-residencial", "ideal"]);
    const ejemplo = r.find((a) => a.id === "ejemplo-z-residencial")!;
    expect(ejemplo.datoDeEjemplo).toBe(true);
    expect(ejemplo.zona).toBe("z-residencial");
    expect(asignarZona(ejemplo.coordenadas, zonas)?.id).toBe("z-residencial");
    expect(ejemplo.sello.zonaPRC).toBe("UR");
  });

  it("es determinista y no rellena sin zonas pedidas o con rellenar: false", () => {
    const una = construirAvisosConSello(avisos, zonas, { zonas: ["z-residencial"] });
    const otra = construirAvisosConSello(avisos, zonas, { zonas: ["z-residencial"] });
    expect(una).toEqual(otra);
    expect(construirAvisosConSello(avisos, zonas, {}).map((a) => a.id)).toEqual(["ideal"]);
    expect(construirAvisosConSello(avisos, zonas, { zonas: ["z-residencial"], rellenar: false })).toEqual([]);
  });

  it("a igual calce pone primero el aviso real", () => {
    const r = construirAvisosConSello(
      [aviso("real", [-70.612, -33.462], 5_000_000, 90)].map((a) => ({ ...a, datoDeEjemplo: false })),
      zonas,
      { zonas: ["z-comercial", "z-residencial"] },
    );
    expect(r[0].datoDeEjemplo).toBe(false);
  });
});

describe("avisos reales de portales", () => {
  it("se ubican en las cuatro comunas, con su portal y enlace, sin marca de ejemplo", async () => {
    const { avisosReales } = await import("@/components/marketplace/avisosReales");
    const { buscarAvisosConSello } = await import("@/components/marketplace/avisos");
    const reales = avisosReales();
    expect(reales.length).toBeGreaterThan(200);
    for (const a of reales) {
      expect(a.datoDeEjemplo).toBe(false);
      expect(a.origen?.url).toMatch(/^https:\/\//);
      expect(a.superficieM2).toBeGreaterThan(0);
      expect(a.precioArriendoMensualCLP).toBeGreaterThan(0);
    }
    const conSello = buscarAvisosConSello({ giro: "restaurante" }).filter((a) => !a.datoDeEjemplo);
    const comunas = new Set(conSello.map((a) => a.zona.slice(3, 8)));
    // Un aviso de borde puede caer en una zona de una comuna vecina (hoy hay 34 cargadas): las 4 con avisos siempre están.
    for (const cut of ["13110", "13114", "13120", "13123"]) expect(comunas.has(cut)).toBe(true);
  });
});

describe("buscarAviso (trámites)", () => {
  it("encuentra un aviso real y regenera un local de ejemplo desde su id", async () => {
    const { buscarAviso } = await import("@/components/marketplace/avisos");
    const { avisosReales } = await import("@/components/marketplace/avisosReales");
    const real = avisosReales()[0];
    expect(buscarAviso(real.id)?.id).toBe(real.id);
    const ejemplo = buscarAviso("ejemplo-mz-13123021005011");
    expect(ejemplo).toMatchObject({ datoDeEjemplo: true, zonaPRC: "UpR y Er" });
    expect(buscarAviso("ejemplo-no-existe")).toBeUndefined();
  });
});
