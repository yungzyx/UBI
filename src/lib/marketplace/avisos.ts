import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { bbox, distance } from "@turf/turf";
import type { AvisoConSello, Perfil, Zona } from "@/lib/types";
import { avisosMock } from "@/lib/mock";
import { comunaDeZona } from "@/lib/comunas";
import { calcularCalce, giroPermitido } from "./calce";
import { parsearAvisosGeojson, type AvisoFuente } from "./avisosGeojson";
import { avisosReales } from "./avisosReales";
import { avisoEjemplo, preciosM2PorComuna, zonaDeAvisoEjemplo } from "./avisosEjemplo";
import { calcularSello, tablasUsos } from "@/lib/normativa";
import { asignarZona, cargarZonas, hayZonasReales } from "./zonas";

const RUTA_AVISOS_GEOJSON = path.join(process.cwd(), "data", "avisos.geojson");

/**
 * Avisos del marketplace: los publicados en portales (data/avisos/<comuna>.json) más los 16 predios de
 * ejemplo de data/avisos.geojson. Sin zonas reales, los mocks.
 */
export function cargarAvisos(): AvisoFuente[] {
  if (!hayZonasReales()) return avisosMock.map(({ zona: _zona, sello: _sello, calce: _calce, ...aviso }) => aviso);
  const ejemplos = existsSync(RUTA_AVISOS_GEOJSON)
    ? parsearAvisosGeojson(JSON.parse(readFileSync(RUTA_AVISOS_GEOJSON, "utf8")))
    : [];
  return [...avisosReales(), ...ejemplos];
}

export interface ConsultaAvisos {
  giro?: string;
  zonas?: string[];
  /** Con `zonas`: incluye también los avisos a esta distancia (m) o menos del centroide de alguna de ellas. */
  radioM?: number;
  perfil?: Pick<Perfil, "presupuestoArriendoMensualCLP" | "superficieMinM2">;
  /** Con `zonas`: agrega un local de ejemplo en cada zona pedida que no tenga ningún aviso. Por defecto, sí. */
  rellenar?: boolean;
}

type Caja = [number, number, number, number];
const cajas = new WeakMap<Zona[], Caja[]>();
const asignaciones = new WeakMap<AvisoFuente[], WeakMap<Zona[], (Zona | undefined)[]>>();

/** Zona de un punto, descartando primero por caja (las comunas suman ~9.700 zonas). */
function zonaDe(coordenadas: [number, number], zonas: Zona[]): Zona | undefined {
  let c = cajas.get(zonas);
  if (!c) {
    c = zonas.map((z) => bbox(z.geometria) as Caja);
    cajas.set(zonas, c);
  }
  const [x, y] = coordenadas;
  const candidatas = zonas.filter((_, i) => x >= c[i][0] && x <= c[i][2] && y >= c[i][1] && y <= c[i][3]);
  return asignarZona(coordenadas, candidatas);
}

/** Zona de cada aviso, calculada una vez por lista de avisos y de zonas. */
function zonasDeAvisos(avisos: AvisoFuente[], zonas: Zona[]): (Zona | undefined)[] {
  let porZonas = asignaciones.get(avisos);
  if (!porZonas) {
    porZonas = new WeakMap();
    asignaciones.set(avisos, porZonas);
  }
  let r = porZonas.get(zonas);
  if (!r) {
    r = avisos.map((a) => zonaDe(a.coordenadas, zonas));
    porZonas.set(zonas, r);
  }
  return r;
}

function conSello(aviso: AvisoFuente, zona: Zona, consulta: ConsultaAvisos): AvisoConSello {
  const { zonaPRC, ...resto } = aviso;
  // Sello real: el mismo filtro del PRC de la comuna que usa el evaluador de Normativa. Primero la zona del predio.
  const sello = calcularSello({ zonaPRC: zonaPRC ?? zona.zonaPRC }, tablasUsos[comunaDeZona(zona.id)]);
  const { calce } = calcularCalce(resto, consulta.perfil ?? {}, giroPermitido(sello, consulta.giro));
  return { ...resto, zona: zona.id, sello, calce };
}

export function construirAvisosConSello(avisos: AvisoFuente[], zonas: Zona[], consulta: ConsultaAvisos): AvisoConSello[] {
  const filtroZonas = consulta.zonas && consulta.zonas.length > 0 ? new Set(consulta.zonas) : null;
  const radioM = consulta.radioM ?? 0;
  const pedidas = filtroZonas ? zonas.filter((z) => filtroZonas.has(z.id)) : [];
  const centroides = radioM > 0 ? pedidas.map((z) => z.centroide) : [];
  const cerca = (coordenadas: [number, number]) =>
    centroides.some((c) => distance(c, coordenadas, { units: "meters" }) <= radioM);

  const zonasAvisos = zonasDeAvisos(avisos, zonas);
  const conAviso = new Set<string>();
  const resultado: AvisoConSello[] = [];
  avisos.forEach((aviso, i) => {
    const zona = zonasAvisos[i];
    if (!zona) return;
    conAviso.add(zona.id);
    if (filtroZonas && !filtroZonas.has(zona.id) && !cerca(aviso.coordenadas)) return;
    resultado.push(conSello(aviso, zona, consulta));
  });

  if (filtroZonas && consulta.rellenar !== false) {
    const vacias = pedidas.filter((z) => !conAviso.has(z.id));
    if (vacias.length > 0) {
      const preciosM2 = preciosM2PorComuna(avisos, zonas, zonaDe);
      for (const zona of vacias) {
        resultado.push(conSello(avisoEjemplo(zona, preciosM2.get(comunaDeZona(zona.id))), zona, consulta));
      }
    }
  }

  // A igual calce, primero los avisos reales; luego el más barato.
  return resultado.sort(
    (a, b) =>
      b.calce - a.calce ||
      Number(a.datoDeEjemplo) - Number(b.datoDeEjemplo) ||
      a.precioArriendoMensualCLP - b.precioArriendoMensualCLP,
  );
}

export function buscarAvisosConSello(consulta: ConsultaAvisos): AvisoConSello[] {
  return construirAvisosConSello(cargarAvisos(), cargarZonas(), consulta);
}

/** Un aviso por su id; los locales de ejemplo se regeneran desde la zona que lleva su id. */
export function buscarAvisoConSello(id: string, consulta: Omit<ConsultaAvisos, "zonas">): AvisoConSello | undefined {
  const zonaEjemplo = zonaDeAvisoEjemplo(id);
  if (zonaEjemplo) {
    return buscarAvisosConSello({ ...consulta, zonas: [zonaEjemplo], radioM: 0 }).find((a) => a.id === id);
  }
  return buscarAvisosConSello({ ...consulta, rellenar: false }).find((aviso) => aviso.id === id);
}

/** Un aviso sin Sello (para los trámites), real o de ejemplo. */
export function buscarAviso(id: string): AvisoFuente | undefined {
  const avisos = cargarAvisos();
  const zonaEjemplo = zonaDeAvisoEjemplo(id);
  if (!zonaEjemplo) return avisos.find((a) => a.id === id);
  const zonas = cargarZonas();
  const zona = zonas.find((z) => z.id === zonaEjemplo);
  if (!zona) return undefined;
  return avisoEjemplo(zona, preciosM2PorComuna(avisos, zonas, zonaDe).get(comunaDeZona(zona.id)));
}
