import { describe, expect, it } from "vitest";
import { lineasCatalogo, perfilDesdeLLM } from "@/lib/agentes/interprete";
import { FACTORES } from "@/lib/factores";
import { evaluadores } from "@/lib/motor/registro";

describe("Intérprete con los 36 factores", () => {
  it("acepta factores nuevos con su peso, ignora sus parámetros y descarta ids que no existen", () => {
    const perfil = perfilDesdeLLM(
      {
        giro: "ortopedia",
        descripcionGiro: "Ortopedia cerca de clínicas",
        publicoObjetivo: [],
        factores: {
          salud: { peso: 0.6, justificacion: "Tus clientes salen de las clínicas", etiquetas: ["x=y"], radioM: 50 },
          demanda: { peso: 0.4 },
          inventado: { peso: 1 },
        },
      },
      "Quiero abrir una ortopedia cerca de clínicas",
    );
    expect(perfil.pesos.salud).toBe(0.6);
    expect(perfil.pesos.demanda).toBe(0.4);
    expect(Object.keys(perfil.factores.parametros)).toEqual(["demanda"]);
    expect(perfil.factores.justificacion.salud).toBe("Tus clientes salen de las clínicas");
    expect(perfil.pesos).not.toHaveProperty("inventado");
  });

  it("el catálogo del prompt nombra cada factor nuevo con lo que incluye", () => {
    const lineas = lineasCatalogo();
    expect(lineas).toContain('- "vida_nocturna": ¿Hay movimiento de noche cerca? Incluye: Bares, Pubs, Discotecas. Sin parámetros.');
    for (const f of FACTORES.slice(7)) expect(lineas).toContain(`- "${f}":`);
  });

  it("el motor tiene un evaluador para cada factor del catálogo", () => {
    for (const f of FACTORES) expect(typeof evaluadores[f], f).toBe("function");
  });
});
