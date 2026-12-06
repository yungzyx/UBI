import { describe, expect, it } from "vitest";
import { esEventoFinal, formatearRestante, partirLineas, progresoEstimado } from "@/components/vivo/ndjson";

describe("partirLineas", () => {
  it("devuelve las líneas completas y guarda el pedazo incompleto", () => {
    expect(partirLineas('{"a":1}\n{"b":2}\n{"c"')).toEqual({ lineas: ['{"a":1}', '{"b":2}'], resto: '{"c"' });
  });
  it("ignora líneas vacías y tolera \\r\\n", () => {
    expect(partirLineas('{"a":1}\r\n\n{"b":2}\n')).toEqual({ lineas: ['{"a":1}', '{"b":2}'], resto: "" });
  });
});

describe("formatearRestante", () => {
  it("redondea hacia arriba en segundos", () => {
    expect(formatearRestante(8200)).toBe("~9 s");
    expect(formatearRestante(2000)).toBe("~2 s");
  });
  it("nunca muestra 0 ni negativos: «casi listo»", () => {
    expect(formatearRestante(1500)).toBe("casi listo");
    expect(formatearRestante(-3000)).toBe("casi listo");
    expect(formatearRestante(Number.NaN)).toBe("casi listo");
  });
});

describe("progresoEstimado", () => {
  it("avanza con el tiempo y se detiene en 95 % hasta el resultado", () => {
    expect(progresoEstimado(0, 0, 10_000)).toBe(0);
    expect(progresoEstimado(5_000, 0, 10_000)).toBe(0.5);
    expect(progresoEstimado(20_000, 0, 10_000)).toBe(0.95);
  });
});

describe("esEventoFinal", () => {
  it("cierra con el resultado, la pregunta o un error sin plan B detrás", () => {
    expect(esEventoFinal({ tipo: "resultado" })).toBe(true);
    expect(esEventoFinal({ tipo: "pregunta" })).toBe(true);
    expect(esEventoFinal({ tipo: "error", planB: false })).toBe(true);
  });
  it("con la Deliberación pendiente, el resultado no cierra: la cierra su propio evento", () => {
    expect(esEventoFinal({ tipo: "resultado", deliberacionPendiente: true })).toBe(false);
    expect(esEventoFinal({ tipo: "deliberacion" })).toBe(true);
  });
  it("sigue leyendo si el error trae un resultado del plan B, y en las etapas", () => {
    expect(esEventoFinal({ tipo: "error", planB: true })).toBe(false);
    expect(esEventoFinal({ tipo: "inicio" })).toBe(false);
    expect(esEventoFinal({ tipo: "ranking" })).toBe(false);
  });
});
