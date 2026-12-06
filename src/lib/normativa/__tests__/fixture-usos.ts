import { factoresDePrueba, pesosCon } from "../../../../tests/helpers/perfil";
import type { Perfil, Zona } from "../../types";

/**
 * FIXTURE INVENTADO, solo para tests. No corresponde a ningún PRC real:
 * zonas, artículos y reglas son ficticios.
 */
export const TABLA_INVENTADA = {
  version: 1,
  comuna: "Comuna Ficticia (fixture inventado)",
  datoDeEjemplo: true,
  fuente: {
    nombre: "PRC Comuna Ficticia, Ordenanza Local (INVENTADO)",
    url: "https://example.org/prc-ficticio.pdf",
    fecha: "2026-01-01",
  },
  giros: [
    { codigo: "cafeteria", nombre: "Cafetería" },
    { codigo: "panaderia", nombre: "Panadería" },
    { codigo: "jardin_infantil", nombre: "Jardín infantil" },
  ],
  zonas: [
    {
      codigo: "ZF-1",
      nombre: "Zona mixta ficticia",
      usos: [
        { giro: "cafeteria", permitido: true, articulo: "Art. 1 (inventado)", razon: "Uso comercial permitido en ZF-1." },
        { giro: "panaderia", permitido: true, articulo: "Art. 1 (inventado)", razon: "Uso comercial permitido en ZF-1." },
        { giro: "jardin_infantil", permitido: "ambiguo", razon: "Equipamiento educacional condicionado." },
      ],
    },
    {
      codigo: "ZF-2",
      nombre: "Zona residencial ficticia",
      fuente: { nombre: "PRC Comuna Ficticia, Plano ZF-2 (INVENTADO)", fecha: "2026-02-01" },
      usos: [
        { giro: "cafeteria", permitido: false, articulo: "Art. 2 (inventado)", razon: "Uso comercial prohibido en ZF-2." },
        { giro: "jardin_infantil", permitido: true, articulo: "Art. 3 (inventado)", razon: "Equipamiento educacional permitido en ZF-2." },
      ],
    },
  ],
};

const cuadrado = (x: number, y: number): Zona["geometria"] => ({
  type: "Polygon",
  coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]],
});

export const zona = (id: string, zonaPRC: string | undefined, x = 0, y = 0): Zona => ({
  id,
  geometria: cuadrado(x, y),
  centroide: [x + 0.5, y + 0.5],
  ...(zonaPRC === undefined ? {} : { zonaPRC }),
});

export const perfil = (giro: string): Perfil => ({
  giro,
  descripcionGiro: giro,
  publicoObjetivo: [],
  pesos: pesosCon({ demanda: 0.25, competencia: 0.25, costo: 0.25, acceso_metro: 0.25 }),
  factores: factoresDePrueba(giro),
  textoOriginal: "fixture",
});
