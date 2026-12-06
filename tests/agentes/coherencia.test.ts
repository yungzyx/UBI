import { describe, expect, it } from "vitest";
import { PreguntaAnalisis, revisarCoherencia } from "@/lib/agentes/coherencia";
import { atenderAnalizar } from "@/lib/agentes/endpoint";
import { atenderAnalizarStream, type EventoVivo } from "@/lib/agentes/endpoint-stream";
import type { DependenciasAnalisis } from "@/lib/agentes/analizar";
import { interpretarSinLLM } from "@/lib/agentes/interprete";
import { resolverUbicacion } from "@/lib/agentes/lugares";
import { NOMBRES_COMUNAS_UBI, NOMBRES_COMUNAS_VERIFICADAS, preguntaDe } from "@/lib/agentes/seguridad";
import { llmFalso } from "./llm-falso";

const perfilDe = (texto: string) => interpretarSinLLM(texto);

describe("revisarCoherencia: cifras", () => {
  it("un arriendo imposible en el mensaje actual → pregunta, sin tocar el perfil", () => {
    const texto = "Quiero una cafetería con arriendo de hasta 500 millones al mes";
    const r = revisarCoherencia(perfilDe(texto), texto);
    expect(r.pregunta?.mensaje).toContain("$500.000.000");
    expect(r.pregunta?.sugerencias).toContain("Aún no lo sé");
  });

  it("si el arriendo imposible viene de un mensaje anterior, se descarta y sigue (nunca repite la pregunta)", () => {
    const perfil = perfilDe("Quiero una cafetería con arriendo de hasta 500 millones al mes");
    const r = revisarCoherencia(perfil, "Aún no lo sé");
    expect(r.pregunta).toBeUndefined();
    expect(r.perfil.presupuestoArriendoMensualCLP).toBeUndefined();
    expect(r.ajustes.length).toBe(1);
  });

  it("una superficie imposible → pregunta; una normal pasa", () => {
    const enorme = "Tienda de zapatos de 50000 m2";
    expect(revisarCoherencia(perfilDe(enorme), enorme).pregunta?.mensaje).toContain("m²");
    const normal = "Restaurante de 80 m2 con arriendo de hasta $1.500.000";
    const r = revisarCoherencia(perfilDe(normal), normal);
    expect(r.pregunta).toBeUndefined();
    expect(r.perfil).toMatchObject({ superficieMinM2: 80, presupuestoArriendoMensualCLP: 1_500_000 });
  });
});

describe("revisarCoherencia: comuna y lugar", () => {
  it("comuna y lugar de comunas distintas en el mismo mensaje → pregunta con ambas salidas", () => {
    const texto = "Restaurante en Ñuñoa cerca del Metro Manuel Montt";
    const perfil = perfilDe(texto);
    expect(perfil).toMatchObject({ comuna: "nunoa", ubicacion: { referencia: "Metro Manuel Montt" } });
    const r = revisarCoherencia(perfil, texto);
    expect(r.pregunta?.mensaje).toBe("Metro Manuel Montt está en Providencia, no en Ñuñoa. ¿Dónde quieres buscar?");
    expect(r.pregunta?.sugerencias).toEqual(["Cerca de Metro Manuel Montt", "En Ñuñoa"]);
  });

  it("si el último mensaje elige la comuna, el lugar de antes se descarta", () => {
    const perfil = perfilDe("Restaurante en Ñuñoa cerca del Metro Manuel Montt");
    const r = revisarCoherencia(perfil, "En Ñuñoa");
    expect(r.pregunta).toBeUndefined();
    expect(r.perfil.ubicacion).toBeUndefined();
    expect(r.perfil.comuna).toBe("nunoa");
  });

  it("si el último mensaje elige el lugar, la comuna se alinea con él", () => {
    const perfil = perfilDe("Restaurante en Ñuñoa cerca del Metro Manuel Montt");
    const r = revisarCoherencia(perfil, "Cerca de Metro Manuel Montt");
    expect(r.pregunta).toBeUndefined();
    expect(r.perfil).toMatchObject({ comuna: "providencia", ubicacion: { referencia: "Metro Manuel Montt" } });
  });
});

describe("revisarCoherencia: comunas con normativa inferida (datos sintetizados)", () => {
  it("nombrar una comuna sin ordenanza verificada (Puente Alto) pasa: UBI busca ahí y Normativa lo rotula", () => {
    const texto = "Quiero abrir una panadería en Puente Alto";
    const perfil = perfilDe(texto);
    expect(perfil.comuna).toBe("puente-alto");
    const r = revisarCoherencia(perfil, texto);
    expect(r.pregunta).toBeUndefined();
    expect(r.perfil.comuna).toBe("puente-alto");
  });

  it("la comuna de un mensaje anterior se conserva al refinar", () => {
    const r = revisarCoherencia(perfilDe("Quiero abrir una panadería en Puente Alto"), "Para familias jóvenes");
    expect(r.pregunta).toBeUndefined();
    expect(r.perfil.comuna).toBe("puente-alto");
  });

  it("una comuna verificada que no es predeterminada (Maipú) pasa", () => {
    const texto = "Quiero abrir una ferretería en Maipú";
    const r = revisarCoherencia(perfilDe(texto), texto);
    expect(r.pregunta).toBeUndefined();
    expect(r.perfil.comuna).toBe("maipu");
  });
});

describe("resolverUbicacion: la estación sin la palabra «metro»", () => {
  it.each([
    ["Gimnasio cerca de Tobalaba", "Metro Tobalaba"],
    ["I want a coffee shop near Los Leones metro station", "Metro Los Leones"],
  ])("%s → %s", (texto, referencia) => {
    expect(resolverUbicacion(texto)?.referencia).toBe(referencia);
  });

  it("un nombre que también es comuna sigue siendo la comuna, no la estación", () => {
    expect(resolverUbicacion("Quiero una cafetería en Ñuñoa")).toBeUndefined();
    expect(resolverUbicacion("Quiero una cafetería en Providencia")).toBeUndefined();
  });
});

describe("preguntas del Guardián", () => {
  it("fuera_de_cobertura ofrece las comunas verificadas; varios_negocios pide elegir uno", () => {
    expect(preguntaDe("fuera_de_cobertura")?.sugerencias).toEqual(NOMBRES_COMUNAS_VERIFICADAS.map((n) => `En ${n}`));
    expect(NOMBRES_COMUNAS_UBI).toContain("Puente Alto"); // el Guardián conoce todas las comunas cargadas
    expect(preguntaDe("varios_negocios")?.mensaje).toContain("un negocio a la vez");
    expect(preguntaDe("bloquear")).toBeNull();
  });
});

describe("endpoints: preguntar antes de buscar", () => {
  const pedir = (cuerpo: unknown, ruta = "analizar") =>
    new Request(`http://localhost/api/${ruta}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
  const deps = (llm: DependenciasAnalisis["llm"]): DependenciasAnalisis => ({
    llm,
    obtenerZonas: () => [],
    analizarZonas: () => ({ top: [], todas: [], descartadas: [] }),
  });
  const guardianDice = (veredicto: string) =>
    llmFalso((p) => (p.sistema.includes("Guardián") ? JSON.stringify({ veredicto, motivo: "criterio" }) : "no es json"));

  it("una cifra imposible responde 422 con la pregunta, aun sin LLM, y nunca el plan B", async () => {
    const res = await atenderAnalizar(pedir({ texto: "Cafetería con arriendo de hasta 500 millones al mes" }), deps(null));
    expect(res.status).toBe(422);
    expect(res.headers.get("x-ubi-pregunta")).toBe("coherencia");
    expect(res.headers.get("x-ubi-plan-b")).toBeNull();
    expect(await res.json()).toMatchObject({ bloqueado: false, origen: "coherencia", pregunta: { sugerencias: expect.any(Array) } });
  });

  it("varios_negocios en el stream: inicio y pregunta", async () => {
    const res = await atenderAnalizarStream(pedir({ texto: "Una veterinaria y una panadería" }, "analizar/stream"), deps(guardianDice("varios_negocios")));
    const evs = (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l) as EventoVivo);
    expect(evs.map((e) => e.tipo)).toEqual(["inicio", "pregunta"]);
    expect(evs[1]).toMatchObject({ mensaje: preguntaDe("varios_negocios")!.mensaje });
  });

  it("fuera_de_cobertura en /api/analizar: 422 con las comunas como respuestas rápidas", async () => {
    const res = await atenderAnalizar(pedir({ texto: "Panadería en Viña del Mar" }), deps(guardianDice("fuera_de_cobertura")));
    expect(res.status).toBe(422);
    expect(res.headers.get("x-ubi-guardian")).toBe("fuera_de_cobertura");
    expect(await res.json()).toMatchObject({ bloqueado: false, pregunta: preguntaDe("fuera_de_cobertura") });
  });

  it("PreguntaAnalisis no es un error del pipeline", () => {
    expect(new PreguntaAnalisis({ mensaje: "x", sugerencias: [] }, "coherencia")).toBeInstanceOf(Error);
  });
});
