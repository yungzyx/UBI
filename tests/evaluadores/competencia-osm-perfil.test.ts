import { describe, expect, it } from "vitest";
import { efectoDelPerfil, evaluarCompetenciaZona, girosCompetidores } from "@/lib/evaluadores/competencia-osm";
import { zonasProvidencia } from "@/lib/zonas";

const perfil = (giro: string, etiquetas: string[], sentido: "evitar" | "agrupar" = "evitar") =>
  ({ giro, factores: { parametros: { competencia: { etiquetas, radioM: 500, sentido } }, justificacion: {}, origen: "llm" } }) as never;

describe("competencia OSM con el perfil del motor", () => {
  it("un giro fuera del catálogo se resuelve por las etiquetas OSM que eligió la IA", () => {
    expect(girosCompetidores(perfil("tienda_de_zapatos", ["shop=shoes"]))).toEqual(["zapateria"]);
    expect(girosCompetidores(perfil("cafeteria", []))).toEqual(["cafeteria"]);
    expect(girosCompetidores(perfil("algo_raro", ["shop=inexistente"]))).toEqual([]);
  });

  it("la tabla de aglomeración manda sobre el sentido de la IA; sin tabla, vale la IA", () => {
    expect(efectoDelPerfil(perfil("tienda_de_zapatos", ["shop=shoes"], "evitar"))).toMatchObject({ efecto: "favorece", origen: "tabla" });
    expect(efectoDelPerfil(perfil("clinica_veterinaria", ["amenity=veterinary"], "agrupar"))).toMatchObject({ efecto: "favorece", origen: "ia" });
    expect(efectoDelPerfil(perfil("clinica_veterinaria", ["amenity=veterinary"], "evitar"))).toMatchObject({ efecto: "penaliza", origen: "ia" });
  });

  it("si el usuario pide poca competencia (o estar junto a otros), su pedido manda sobre la tabla", () => {
    const conTexto = (giro: string, etiquetas: string[], sentido: "evitar" | "agrupar", textoOriginal: string) =>
      ({ ...(perfil(giro, etiquetas, sentido) as object), textoOriginal }) as never;
    expect(efectoDelPerfil(conTexto("restaurante", ["amenity=restaurant"], "evitar", "Un restaurante cerca del Metro, con poca competencia"))).toMatchObject({ efecto: "penaliza", origen: "usuario" });
    expect(efectoDelPerfil(conTexto("tienda_de_zapatos", ["shop=shoes"], "evitar", "Zapatería sin competencia cerca"))).toMatchObject({ efecto: "penaliza", origen: "usuario" });
    expect(efectoDelPerfil(conTexto("veterinaria", ["amenity=veterinary"], "agrupar", "Un bar donde haya otros bares"))).toMatchObject({ efecto: "favorece", origen: "usuario" });
    // Sin pedido explícito sigue mandando la tabla.
    expect(efectoDelPerfil(conTexto("tienda_de_zapatos", ["shop=shoes"], "evitar", "¿Dónde instalo mi tienda de zapatos?"))).toMatchObject({ efecto: "favorece", origen: "tabla" });
  });

  it("sin giros que contar, la zona queda sin dato", () => {
    const r = evaluarCompetenciaZona(perfil("algo_raro", ["shop=inexistente"]), zonasProvidencia()[0]);
    expect(r.sinDato).toBe(true);
    expect(r.puntaje).toBe(50);
  });
});
