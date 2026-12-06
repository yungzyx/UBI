import { factoresDePrueba, pesosCon } from "../../../../tests/helpers/perfil";
import type { Perfil, Zona } from "../../types";

/**
 * FIXTURE INVENTADO, solo para tests. Las cifras no provienen del censo
 * ni de ninguna comuna real.
 */
export const DEMANDA_INVENTADA = {
  version: 1,
  comuna: "Comuna Ficticia (fixture inventado)",
  datoDeEjemplo: true,
  fuente: { nombre: "Censo ficticio (INVENTADO)", url: "https://example.org/censo-ficticio", fecha: "2024-01-01" },
  variables: [
    { codigo: "personas_0_5", nombre: "Personas de 0 a 5 años", unidad: "personas", detalle: "Columna EDAD_0A5 (inventada)" },
    { codigo: "personas_6_13", nombre: "Personas de 6 a 13 años", unidad: "personas" },
    { codigo: "personas_14_17", nombre: "Personas de 14 a 17 años", unidad: "personas" },
    { codigo: "personas_60_mas", nombre: "Personas de 60 años o más", unidad: "personas" },
  ],
  zonas: [
    { zona: "z-baja", valores: { personas_0_5: 10, personas_6_13: 40, personas_14_17: 40, personas_60_mas: 300 } },
    { zona: "z-media", valores: { personas_0_5: 60, personas_6_13: 40, personas_14_17: 40, personas_60_mas: 100 } },
    { zona: "z-alta", valores: { personas_0_5: 110, personas_6_13: 40, personas_14_17: 40, personas_60_mas: 50 } },
    { zona: "z-incompleta", valores: { personas_60_mas: 80 } },
  ],
};

export const zona = (id: string): Zona => ({
  id,
  geometria: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
  centroide: [0.5, 0.5],
});

export const perfil = (publicoObjetivo: string[]): Perfil => ({
  giro: "cafeteria",
  descripcionGiro: "Cafetería",
  publicoObjetivo,
  pesos: pesosCon({ demanda: 0.25, competencia: 0.25, costo: 0.25, acceso_metro: 0.25 }),
  factores: factoresDePrueba("cafeteria"),
  textoOriginal: "fixture",
});
