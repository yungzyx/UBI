import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { distance } from "@turf/turf";
import type { AvisoConSello, Perfil, Zona } from "@/lib/types";
import { avisosMock } from "@/lib/mock";
import { calcularCalce, giroPermitido } from "./calce";
import { parsearAvisosGeojson, type AvisoFuente } from "./avisosGeojson";
import { calcularSello, tablaUsos } from "@/lib/normativa";
import { asignarZona, cargarZonas, hayZonasReales } from "./zonas";

const RUTA_AVISOS_GEOJSON = path.join(process.cwd(), "data", "avisos.geojson");

export function cargarAvisos(): AvisoFuente[] {
  if (hayZonasReales() && existsSync(RUTA_AVISOS_GEOJSON)) {
    return parsearAvisosGeojson(JSON.parse(readFileSync(RUTA_AVISOS_GEOJSON, "utf8")));
  }
  return avisosMock.map(({ zona: _zona, sello: _sello, calce: _calce, ...aviso }) => aviso);
}

export interface ConsultaAvisos {
  giro?: string;
  zonas?: string[];
  /** Con `zonas`: incluye también los avisos a esta distancia (m) o menos del centroide de alguna de ellas. */
  radioM?: number;
  perfil?: Pick<Perfil, "presupuestoArriendoMensualCLP" | "superficieMinM2">;
}

export function construirAvisosConSello(avisos: AvisoFuente[], zonas: Zona[], consulta: ConsultaAvisos): AvisoConSello[] {
  const filtroZonas = consulta.zonas && consulta.zonas.length > 0 ? new Set(consulta.zonas) : null;
  const radioM = consulta.radioM ?? 0;
  const centroides = filtroZonas && radioM > 0 ? zonas.filter((z) => filtroZonas.has(z.id)).map((z) => z.centroide) : [];
  const cerca = (coordenadas: [number, number]) =>
    centroides.some((c) => distance(c, coordenadas, { units: "meters" }) <= radioM);
  const resultado: AvisoConSello[] = [];
  for (const { zonaPRC, ...aviso } of avisos) {
    const zona = asignarZona(aviso.coordenadas, zonas);
    if (!zona || (filtroZonas && !filtroZonas.has(zona.id) && !cerca(aviso.coordenadas))) continue;
    // Sello real: el mismo filtro del PRC que usa el evaluador de Normativa. Primero la zona del predio.
    const sello = calcularSello({ zonaPRC: zonaPRC ?? zona.zonaPRC }, tablaUsos);
    const { calce } = calcularCalce(aviso, consulta.perfil ?? {}, giroPermitido(sello, consulta.giro));
    resultado.push({ ...aviso, zona: zona.id, sello, calce });
  }
  return resultado.sort((a, b) => b.calce - a.calce || a.precioArriendoMensualCLP - b.precioArriendoMensualCLP);
}

export function buscarAvisosConSello(consulta: ConsultaAvisos): AvisoConSello[] {
  return construirAvisosConSello(cargarAvisos(), cargarZonas(), consulta);
}

export function buscarAvisoConSello(id: string, consulta: Omit<ConsultaAvisos, "zonas">): AvisoConSello | undefined {
  return buscarAvisosConSello(consulta).find((aviso) => aviso.id === id);
}
