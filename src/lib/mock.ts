import type { AvisoConSello, ResultadoAnalisis, Zona } from "./types";
import resultadoAnalisis from "../../data/mock/resultado-analisis.json";
import avisos from "../../data/mock/avisos.json";
import zonas from "../../data/mock/zonas.json";

export const resultadoAnalisisMock = {
  ...resultadoAnalisis,
  zonas: resultadoAnalisis.zonas as Zona[],
} as ResultadoAnalisis;
export const avisosMock = avisos as AvisoConSello[];
export const zonasMock = zonas as Zona[];
