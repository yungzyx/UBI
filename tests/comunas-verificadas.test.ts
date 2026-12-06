// COMUNAS_VERIFICADAS (src/lib/comunas.ts) debe calzar con los datos: una comuna es verificada si su
// tabla de usos viene de la Ordenanza Local (datoDeEjemplo: false), no inferida de la capa del MINVU.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COMUNAS_VERIFICADAS, LISTA_COMUNAS } from "@/lib/comunas";

function verificadaEnDatos(comuna: string): boolean {
  if (comuna === "providencia") return true; // data/prc-usos.json, escrito y verificado a mano (AGENTS.md §5)
  const ruta = join(process.cwd(), "data", "normativa", comuna, "prc-usos.json");
  if (!existsSync(ruta)) return false;
  return JSON.parse(readFileSync(ruta, "utf8")).datoDeEjemplo === false;
}

describe("COMUNAS_VERIFICADAS", () => {
  it("son exactamente las comunas cargadas con normativa de la Ordenanza Local", () => {
    const enDatos = LISTA_COMUNAS.filter(verificadaEnDatos);
    expect([...COMUNAS_VERIFICADAS].sort()).toEqual([...enDatos].sort());
  });

  it("incluyen las comunas predeterminadas", async () => {
    const { COMUNAS_PREDETERMINADAS } = await import("@/lib/comunas");
    for (const c of COMUNAS_PREDETERMINADAS) expect(COMUNAS_VERIFICADAS).toContain(c);
  });
});
