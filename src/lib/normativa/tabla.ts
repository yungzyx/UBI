import datos from "../../../data/prc-usos.json";
import datosNunoa from "../../../data/normativa/nunoa/prc-usos.json";
import datosLasCondes from "../../../data/normativa/las-condes/prc-usos.json";
import datosLaFlorida from "../../../data/normativa/la-florida/prc-usos.json";
import type { ComunaUBI } from "../comunas";
import { USOS_GENERADOS } from "./tablas.generado";
import { parsearTablaUsos, type TablaUsos } from "./esquema";

/** Tabla de usos del PRC de Providencia (la del demo; la usan el sello y los trámites). */
export const tablaUsos = parsearTablaUsos(datos);

/** Tabla de usos del PRC de cada comuna cargada. */
export const tablasUsos = {
  providencia: tablaUsos,
  nunoa: parsearTablaUsos(datosNunoa),
  "las-condes": parsearTablaUsos(datosLasCondes),
  "la-florida": parsearTablaUsos(datosLaFlorida),
  ...Object.fromEntries(Object.entries(USOS_GENERADOS).map(([slug, datos]) => [slug, parsearTablaUsos(datos)])),
} as Record<ComunaUBI, TablaUsos>;
