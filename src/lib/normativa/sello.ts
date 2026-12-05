import { booleanPointInPolygon } from "@turf/turf";
import type { SelloUBI, Zona } from "../types";
import type { TablaUsos } from "./esquema";
import { consultarRegla } from "./regla";

export const ADVERTENCIA_SELLO = "La confirmación final corresponde a la DOM" as const;
export const SIN_ZONA_PRC = "Sin zona PRC";

export type UbicacionSello = [number, number] | Pick<Zona, "zonaPRC">;

export function zonaEnPunto(punto: [number, number], zonas: Zona[]): Zona | undefined {
  return zonas.find((z) => booleanPointInPolygon(punto, z.geometria));
}

export function calcularSello(ubicacion: UbicacionSello, tabla: TablaUsos, zonas: Zona[] = []): SelloUBI {
  const zonaPRC = Array.isArray(ubicacion) ? zonaEnPunto(ubicacion, zonas)?.zonaPRC : ubicacion.zonaPRC;
  const dictamenes = tabla.giros.map((g) => ({ giro: g.codigo, ...consultarRegla(tabla, zonaPRC, g.codigo) }));
  const codigo = zonaPRC?.trim();
  const zona = tabla.zonas.find((z) => z.codigo === codigo);
  return {
    girosPermitidos: dictamenes.filter((d) => d.permitido === true).map((d) => d.giro),
    zonaPRC: codigo || SIN_ZONA_PRC,
    fuente: zona?.fuente ?? tabla.fuente,
    advertencia: ADVERTENCIA_SELLO,
  };
}
