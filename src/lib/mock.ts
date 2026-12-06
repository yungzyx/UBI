import type { AvisoConSello, ResultadoAnalisis, Zona } from "./types";
import { completarVectores } from "./compat-factores";
import resultadoAnalisis from "../../data/mock/resultado-analisis.json";
import avisos from "../../data/mock/avisos.json";
import zonas from "../../data/mock/zonas.json";

export const resultadoAnalisisMock = completarVectores({
  ...resultadoAnalisis,
  zonas: resultadoAnalisis.zonas as Zona[],
} as ResultadoAnalisis);
export const avisosMock = avisos as AvisoConSello[];
export const zonasMock = zonas as Zona[];
