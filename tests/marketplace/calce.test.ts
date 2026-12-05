import { describe, expect, it } from "vitest";
import { calcularCalce, puntajePrecio, puntajeSuperficie } from "@/components/marketplace/calce";

describe("puntajePrecio", () => {
  it("da 100 si el arriendo cabe en el presupuesto", () => {
    expect(puntajePrecio(1_500_000, 1_800_000)).toBe(100);
    expect(puntajePrecio(1_800_000, 1_800_000)).toBe(100);
  });
  it("baja linealmente hasta 0 cuando el arriendo supera el presupuesto en 50%", () => {
    expect(puntajePrecio(2_000_000, 1_600_000)).toBe(50);
    expect(puntajePrecio(2_400_000, 1_600_000)).toBe(0);
    expect(puntajePrecio(5_000_000, 1_600_000)).toBe(0);
  });
  it("no puntúa sin presupuesto", () => {
    expect(puntajePrecio(1_000_000)).toBeNull();
  });
});

describe("puntajeSuperficie", () => {
  it("da 100 si el local cumple la superficie mínima", () => {
    expect(puntajeSuperficie(95, 60)).toBe(100);
    expect(puntajeSuperficie(60, 60)).toBe(100);
  });
  it("baja linealmente hasta 0 cuando el local tiene la mitad de la superficie mínima", () => {
    expect(puntajeSuperficie(45, 60)).toBe(50);
    expect(puntajeSuperficie(30, 60)).toBe(0);
  });
  it("no puntúa sin superficie mínima", () => {
    expect(puntajeSuperficie(40)).toBeNull();
  });
});

describe("calcularCalce", () => {
  const perfil = { presupuestoArriendoMensualCLP: 1_600_000, superficieMinM2: 60 };

  it("promedia precio y superficie", () => {
    const r = calcularCalce({ precioArriendoMensualCLP: 2_000_000, superficieM2: 120 }, perfil, true);
    expect(r).toEqual({ calce: 75, precio: 50, superficie: 100, giroPermitido: true });
  });
  it("usa solo los criterios que trae el perfil", () => {
    expect(calcularCalce({ precioArriendoMensualCLP: 2_000_000, superficieM2: 10 }, { presupuestoArriendoMensualCLP: 1_600_000 }, true).calce).toBe(50);
    expect(calcularCalce({ precioArriendoMensualCLP: 2_000_000, superficieM2: 10 }, {}, null).calce).toBe(100);
  });
  it("es 0 cuando el Sello no permite el giro", () => {
    const r = calcularCalce({ precioArriendoMensualCLP: 1_000_000, superficieM2: 100 }, perfil, false);
    expect(r.calce).toBe(0);
    expect(r.giroPermitido).toBe(false);
  });
  it("queda entre 0 y 100", () => {
    for (const precio of [0, 800_000, 1_700_000, 2_300_000, 9_000_000]) {
      for (const sup of [0, 20, 45, 60, 400]) {
        const { calce } = calcularCalce({ precioArriendoMensualCLP: precio, superficieM2: sup }, perfil, true);
        expect(calce).toBeGreaterThanOrEqual(0);
        expect(calce).toBeLessThanOrEqual(100);
      }
    }
  });
});
