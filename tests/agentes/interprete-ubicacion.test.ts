import { describe, expect, it } from "vitest";
import { interpretar, PerfilSchema } from "@/lib/agentes/interprete";
import { LUGARES } from "@/lib/agentes/lugares";
import { llmFalso } from "./llm-falso";

const MANUEL_MONTT = LUGARES.find((l) => l.nombre === "Metro Manuel Montt")!;
const UBICACION_MANUEL_MONTT = {
  referencia: "Metro Manuel Montt",
  lat: MANUEL_MONTT.lat,
  lng: MANUEL_MONTT.lng,
  radioM: 800,
};

const salida = (referenciaUbicacion?: string | null) =>
  JSON.stringify({
    giro: "restaurante",
    descripcionGiro: "Restaurante familiar",
    publicoObjetivo: ["residentes"],
    giroNormativa: "restaurante",
      factores: { demanda: { peso: 0.4 }, competencia: { peso: 0.3, etiquetas: ["amenity=restaurant"] }, costo: { peso: 0.2 }, acceso_metro: { peso: 0.1 } },
    ...(referenciaUbicacion === undefined ? {} : { referenciaUbicacion }),
  });

describe("Intérprete: ubicación", () => {
  it("sin LLM resuelve la referencia del texto con el gazetteer", async () => {
    const r = await interpretar("Quiero un restaurante cerca del Metro Manuel Montt", { llm: null });
    expect(r.perfil.ubicacion).toEqual(UBICACION_MANUEL_MONTT);
    expect(PerfilSchema.parse(r.perfil)).toEqual(r.perfil);
  });

  it("sin LLM y sin lugar conocido no hay ubicación", async () => {
    const r = await interpretar("Restaurante de almuerzos barato para estudiantes", { llm: null });
    expect(r.perfil).not.toHaveProperty("ubicacion");
  });

  it("con LLM, el código resuelve la referencia que el LLM extrae", async () => {
    const r = await interpretar("Un restaurante a pasos de la estación de Manuel Montt", {
      llm: llmFalso(salida("estación Manuel Montt")),
    });
    expect(r.origen).toBe("llm");
    expect(r.perfil.ubicacion).toEqual(UBICACION_MANUEL_MONTT);
  });

  it("con LLM, una referencia que el gazetteer no conoce no agrega ubicación", async () => {
    const r = await interpretar("Un restaurante cerca de la casa de mi abuela", {
      llm: llmFalso(salida("la casa de mi abuela")),
    });
    expect(r.origen).toBe("llm");
    expect(r.perfil).not.toHaveProperty("ubicacion");
  });

  it("con LLM, una referencia desconocida no se cambia por otro lugar mencionado en el texto", async () => {
    const r = await interpretar(
      "Ya tengo un restaurante cerca del Metro Manuel Montt; quiero el nuevo cerca del Teatro Oriente",
      { llm: llmFalso(salida("Teatro Oriente")) },
    );
    expect(r.perfil).not.toHaveProperty("ubicacion");
  });

  it("con LLM sin referencia, igual se resuelve un lugar del gazetteer que esté en el texto", async () => {
    const r = await interpretar("Restaurante familiar cerca del Metro Manuel Montt", { llm: llmFalso(salida(null)) });
    expect(r.perfil.ubicacion).toEqual(UBICACION_MANUEL_MONTT);
  });

  it("el prompt pide solo el nombre del lugar, no coordenadas", async () => {
    const llm = llmFalso(salida(null));
    await interpretar("Restaurante en Providencia", { llm });
    expect(llm.llamadas[0].sistema).toContain("referenciaUbicacion");
    expect(llm.llamadas[0].sistema).toMatch(/No inventes coordenadas/);
  });
});
