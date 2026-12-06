import { describe, expect, it } from "vitest";
import { lugarDeParada, nombrePorParada } from "../../scripts/datos/nombres-paraderos";
import { LISTA_COMUNAS } from "@/lib/comunas";
import { zonasDeComuna } from "@/lib/zonas";

describe("nombres de zona desde el GTFS", () => {
  it("saca el lugar de cada formato de parada del DTPM", () => {
    expect(lugarDeParada({ modo: "bus", nombre: "PA482-Copiapó / esq. Lira" })).toBe("Copiapó con Lira");
    expect(lugarDeParada({ modo: "bus", nombre: "PJ2082-Avenida La Oración  / esq. Av. San Pablo" })).toBe("Avenida La Oración con Av. San Pablo");
    expect(lugarDeParada({ modo: "bus", nombre: "PA1-Parada 6 / (M) Quinta Normal" })).toBe("Metro Quinta Normal");
    expect(lugarDeParada({ modo: "bus", nombre: "PG266-Parada / Mercado de Santiago" })).toBe("Mercado de Santiago");
    expect(lugarDeParada({ modo: "bus", nombre: "Estación Lo Valledor (Anden2)" })).toBe("Estación Lo Valledor");
    expect(lugarDeParada({ modo: "metro", nombre: "Las Parcelas" })).toBe("Metro Las Parcelas");
  });

  it("dice «Cerca de» hasta 300 m y la distancia redondeada más lejos", () => {
    const paradas = [
      { modo: "bus", nombre: "PA482-Copiapó / esq. Lira", coordenadas: [-70.64, -33.45] as [number, number] },
      { modo: "metro", nombre: "Las Parcelas", coordenadas: [-70.7, -33.45] as [number, number] },
    ];
    expect(nombrePorParada([-70.641, -33.45], paradas)).toBe("Cerca de Copiapó con Lira");
    expect(nombrePorParada([-70.645, -33.45], paradas)).toBe("A 450 m de Copiapó con Lira");
    expect(nombrePorParada([-70.64, -33.45], [])).toBeUndefined();
  });

  it("ninguna zona cargada queda sin nombre: la pantalla nunca muestra un código de manzana", () => {
    const sinNombre = LISTA_COMUNAS.flatMap((comuna) => zonasDeComuna(comuna).filter((zona) => !zona.nombre).map((zona) => zona.id));
    expect(sinNombre).toEqual([]);
  });
});
