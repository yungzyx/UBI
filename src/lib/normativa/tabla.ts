import datos from "../../../data/prc-usos.json";
import { parsearTablaUsos } from "./esquema";

export const tablaUsos = parsearTablaUsos(datos);
