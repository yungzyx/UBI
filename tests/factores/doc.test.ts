import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_FACTORES, FACTORES } from "@/lib/factores";
import { generarFactoresMd } from "@/lib/factores-md";

describe("docs/FACTORES.md", () => {
  const generado = generarFactoresMd();

  it("está al día con el catálogo (regenerar con bun scripts/factores-md.ts)", () => {
    if (process.env.ACTUALIZAR_DOCS === "1") writeFileSync("docs/FACTORES.md", generado);
    const archivo = readFileSync("docs/FACTORES.md", "utf8").replace(/\r\n/g, "\n");
    expect(archivo).toBe(generado);
  });

  it("nombra los 36 factores con su id, pregunta y lo que incluye", () => {
    expect(FACTORES).toHaveLength(36);
    for (const f of FACTORES) {
      const ficha = CATALOGO_FACTORES[f];
      expect(generado).toContain(`\`${f}\``);
      expect(generado).toContain(ficha.nombre);
      expect(generado).toContain(ficha.pregunta);
      for (const cosa of ficha.incluye) expect(generado).toContain(cosa);
    }
  });
});
