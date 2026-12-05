import { describe, expect, it } from "vitest";
import type { Aviso, Zona } from "@/lib/types";
import { construirAvisosConSello } from "@/components/marketplace/avisos";
import { parsearAvisosGeojson } from "@/components/marketplace/avisosGeojson";
import { asignarZona } from "@/components/marketplace/zonas";
import { avisosMock, zonasMock } from "@/lib/mock";
import plantilla from "@/components/marketplace/avisos.plantilla.json";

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

const zonas = [cuadrado("z-comercial", "Z-3", -70.62, -33.47), cuadrado("z-residencial", "ZR-1", -70.6, -33.47)];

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
    const r = construirAvisosConSello(avisos, zonas, { giro: "cafeteria", perfil });
    expect(r.map((a) => [a.id, a.zona, a.calce])).toEqual([
      ["ideal", "z-comercial", 100],
      ["caro", "z-comercial", 75],
      ["prohibido", "z-residencial", 0],
    ]);
    expect(r[0].sello.girosPermitidos).toContain("cafeteria");
    expect(r[2].sello.girosPermitidos).not.toContain("cafeteria");
    expect(r[2].sello.zonaPRC).toBe("ZR-1");
    for (const a of r) expect(a.sello.advertencia).toBe("La confirmación final corresponde a la DOM");
  });

  it("filtra por las zonas pedidas", () => {
    const r = construirAvisosConSello(avisos, zonas, { giro: "cafeteria", zonas: ["z-residencial"], perfil });
    expect(r.map((a) => a.id)).toEqual(["prohibido"]);
  });
});

describe("plantilla de data/avisos.geojson", () => {
  it("cumple el formato que lee el endpoint", () => {
    const avisos = parsearAvisosGeojson(plantilla);
    expect(avisos.length).toBeGreaterThan(0);
    for (const a of avisos) expect(a.datoDeEjemplo).toBe(true);
  });
});
