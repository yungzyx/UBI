import { describe, expect, it } from "vitest";
import { mensajeOtraComuna, otrasComunas } from "@/components/chat/ajustar";
import { COMUNAS_VERIFICADAS } from "@/lib/comunas";

describe("Ajustar búsqueda: probar en otra comuna", () => {
  it("ofrece las comunas verificadas menos la que ya se muestra", () => {
    const otras = otrasComunas("mz-13123021005011"); // Providencia
    expect(otras.map((c) => c.id)).toEqual(COMUNAS_VERIFICADAS.filter((c) => c !== "providencia"));
    expect(otras.map((c) => c.nombre)).toContain("Santiago");
    expect(otras.map((c) => c.nombre)).toContain("Ñuñoa");
  });

  it("sin top (ninguna zona permitida) ofrece todas las verificadas", () => {
    expect(otrasComunas().map((c) => c.id)).toEqual(COMUNAS_VERIFICADAS);
  });

  it("el mensaje nombra la comuna tal como se escribe", () => {
    expect(mensajeOtraComuna("San Bernardo")).toBe("Prefiero buscar en San Bernardo");
  });
});
