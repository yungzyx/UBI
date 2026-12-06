import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { etiquetaGiro } from "@/components/marketplace/giros";

// Las etiquetas cortas de la UI están escritas a mano en giros.ts: si una comuna suma un giro a su
// prc-usos.json sin etiqueta, la UI mostraría el código crudo («servicios personales» en minúscula).
const archivos = [
  join("data", "prc-usos.json"),
  ...readdirSync(join("data", "normativa"))
    .map((comuna) => join("data", "normativa", comuna, "prc-usos.json"))
    .filter((ruta) => existsSync(ruta)),
];
const giros = new Set(
  archivos.flatMap((ruta) => (JSON.parse(readFileSync(ruta, "utf8")).giros ?? []).map((g: { codigo: string }) => g.codigo)),
);

describe("etiquetaGiro", () => {
  it.each([...giros])("el giro %s de prc-usos.json tiene etiqueta en giros.ts", (giro) => {
    expect(etiquetaGiro(giro)).not.toBe(giro.replaceAll("_", " "));
  });
});
