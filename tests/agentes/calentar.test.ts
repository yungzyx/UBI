import { describe, expect, it, vi } from "vitest";
import { crearCalentador } from "@/lib/agentes/calentar";
import { COMUNAS_PREDETERMINADAS, comunaDeZona } from "@/lib/comunas";
import { analizarZonas } from "@/lib/motor";
import { evaluadores } from "@/lib/motor/registro";
import { zonasUBI } from "@/lib/zonas";

describe("calentar", () => {
  it("corre el motor una sola vez, sobre las comunas predeterminadas y con un perfil que usa los factores de base", async () => {
    const motor = vi.fn(analizarZonas);
    const calentar = crearCalentador({ obtenerZonas: zonasUBI, analizarZonas: motor });

    const primera = await calentar();
    expect(primera.yaEstaba).toBe(false);
    expect(motor).toHaveBeenCalledTimes(1);
    const [perfil, zonas] = motor.mock.calls[0];
    expect(new Set(zonas.map((z) => comunaDeZona(z.id)))).toEqual(new Set(COMUNAS_PREDETERMINADAS));
    expect(primera.zonas).toBe(zonas.length);
    // Sin los factores caros (Demanda y Competencia) no calentaría lo que tarda en frío.
    expect(perfil.pesos.demanda).toBeGreaterThan(0);
    expect(perfil.pesos.competencia).toBeGreaterThan(0);

    const segunda = await calentar();
    expect(segunda.yaEstaba).toBe(true);
    expect(motor).toHaveBeenCalledTimes(1);
  });

  it("deja lista la competencia: la misma búsqueda después no vuelve a calcular el entorno de cada zona", async () => {
    const calentar = crearCalentador({ obtenerZonas: zonasUBI, analizarZonas });
    await calentar();
    const zonas = zonasUBI().filter((z) => comunaDeZona(z.id) === "providencia");
    const inicio = performance.now();
    evaluadores.competencia({ giro: "restaurante" } as never, zonas);
    // En frío son ~1.500 buffers de Turf (> 300 ms); en caliente, unos pocos ms.
    expect(performance.now() - inicio).toBeLessThan(250);
  });
});
