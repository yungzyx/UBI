import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Aviso, AvisoConSello, Perfil, Zona } from "@/lib/types";
import { avisosMock } from "@/lib/mock";
import { calcularCalce, giroPermitido } from "./calce";
import { parsearAvisosGeojson } from "./avisosGeojson";
import { calcularSello } from "./selloMock";
import { asignarZona, cargarZonas } from "./zonas";

const RUTA_AVISOS_GEOJSON = path.join(process.cwd(), "data", "avisos.geojson");

export function cargarAvisos(): Aviso[] {
  if (existsSync(RUTA_AVISOS_GEOJSON)) {
    return parsearAvisosGeojson(JSON.parse(readFileSync(RUTA_AVISOS_GEOJSON, "utf8")));
  }
  return avisosMock.map(({ zona: _zona, sello: _sello, calce: _calce, ...aviso }) => aviso);
}

export interface ConsultaAvisos {
  giro?: string;
  zonas?: string[];
  perfil?: Pick<Perfil, "presupuestoArriendoMensualCLP" | "superficieMinM2">;
}

export function construirAvisosConSello(avisos: Aviso[], zonas: Zona[], consulta: ConsultaAvisos): AvisoConSello[] {
  const filtroZonas = consulta.zonas && consulta.zonas.length > 0 ? new Set(consulta.zonas) : null;
  const resultado: AvisoConSello[] = [];
  for (const aviso of avisos) {
    const zona = asignarZona(aviso.coordenadas, zonas);
    if (!zona || (filtroZonas && !filtroZonas.has(zona.id))) continue;
    const sello = calcularSello(zona);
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
