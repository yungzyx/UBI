import { describe, expect, it } from "vitest";
import { elegirFinalistas, elegirTop } from "@/lib/motor";
import type { ZonaRankeada } from "@/lib/types";

const z = (zona: string, puntajeFinal: number) =>
  ({ zona, puntajeFinal, puntajes: {}, normativa: { permitido: true }, resultados: [] }) as unknown as ZonaRankeada;

// ~111 m por milésima de grado de latitud.
const CENTROS: Record<string, [number, number]> = {
  a: [-70.6, -33.42], // la mejor
  b: [-70.6, -33.4201], // a ~11 m de a: misma esquina
  c: [-70.6, -33.4202], // misma esquina
  d: [-70.6, -33.43], // a ~1,1 km
  e: [-70.6, -33.44], // a ~2,2 km
};
const centroDe = (id: string) => CENTROS[id];
const ordenadas = [z("a", 90), z("b", 89), z("c", 88), z("d", 80), z("e", 70)];

describe("top por fit, sin repetir la misma esquina", () => {
  it("la #1 es siempre la de mayor fit y las siguientes, las mejores a 500 m o más", () => {
    expect(elegirTop(ordenadas, centroDe).map((x) => x.zona)).toEqual(["a", "d", "e"]);
  });

  it("si no hay suficientes zonas separadas, completa con las de mayor fit", () => {
    expect(elegirTop(ordenadas.slice(0, 4), centroDe).map((x) => x.zona)).toEqual(["a", "b", "d"]);
  });

  it("sin centroides, es el orden por fit de siempre", () => {
    expect(elegirTop(ordenadas, () => undefined).map((x) => x.zona)).toEqual(["a", "b", "c"]);
  });

  it("los finalistas parten por el top y siguen por fit", () => {
    const top = elegirTop(ordenadas, centroDe);
    expect(elegirFinalistas(ordenadas, 4, top)).toEqual(["a", "d", "e", "b"]);
  });
});
