// Datos de los evaluadores de UBIA-9 para todas las comunas cargadas, unidos en un solo conjunto por
// fuente. Unirlos (en vez de elegir por comuna) hace que una zona cerca del límite vea también la
// población, los locales, los paraderos y el suelo del otro lado. Providencia va primero y su fuente
// es la que se conserva; agregar una comuna es agregar una fila a DATOS.
import censoProvidencia from "../../../data/demanda/providencia-manzanas.json";
import censoNunoa from "../../../data/demanda/nunoa-manzanas.json";
import censoLasCondes from "../../../data/demanda/las-condes-manzanas.json";
import censoLaFlorida from "../../../data/demanda/la-florida-manzanas.json";
import osmProvidencia from "../../../data/competencia/providencia-osm.json";
import osmNunoa from "../../../data/competencia/nunoa-osm.json";
import osmLasCondes from "../../../data/competencia/las-condes-osm.json";
import osmLaFlorida from "../../../data/competencia/la-florida-osm.json";
import transporteProvidencia from "../../../data/accesibilidad/providencia-transporte.json";
import transporteNunoa from "../../../data/accesibilidad/nunoa-transporte.json";
import transporteLasCondes from "../../../data/accesibilidad/las-condes-transporte.json";
import transporteLaFlorida from "../../../data/accesibilidad/la-florida-transporte.json";
import sueloProvidencia from "../../../data/costo/providencia-suelo.json";
import sueloNunoa from "../../../data/costo/nunoa-suelo.json";
import sueloLasCondes from "../../../data/costo/las-condes-suelo.json";
import sueloLaFlorida from "../../../data/costo/la-florida-suelo.json";
import { DATOS_GENERADOS } from "./datos-comunas.generado";
import type { Fuente } from "@/lib/types";

type Json = Record<string, unknown>;

interface DatosComuna {
  nombre: string;
  cut: number;
  censo: unknown;
  osm: unknown;
  transporte: unknown;
  suelo: unknown;
}

const DATOS: DatosComuna[] = [
  { nombre: "Providencia", cut: 13123, censo: censoProvidencia, osm: osmProvidencia, transporte: transporteProvidencia, suelo: sueloProvidencia },
  { nombre: "Ñuñoa", cut: 13120, censo: censoNunoa, osm: osmNunoa, transporte: transporteNunoa, suelo: sueloNunoa },
  { nombre: "Las Condes", cut: 13114, censo: censoLasCondes, osm: osmLasCondes, transporte: transporteLasCondes, suelo: sueloLasCondes },
  { nombre: "La Florida", cut: 13110, censo: censoLaFlorida, osm: osmLaFlorida, transporte: transporteLaFlorida, suelo: sueloLaFlorida },
  ...DATOS_GENERADOS,
];

const lista = (xs: (string | number)[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);
const COMUNAS = lista(DATOS.map((d) => d.nombre));
const CODIGOS = lista(DATOS.map((d) => d.cut));
const [base, ...otras] = DATOS;

/** Misma fuente para todas las comunas: se conserva su nombre, url y fecha, y el detalle nombra las comunas. */
function unir(a: Fuente, detalle: string): Fuente {
  return { ...a, detalle };
}

const comoFuente = (x: unknown) => (x as Json).fuente as Fuente;

export const censoUBI = {
  fuente: unir(
    comoFuente(base.censo),
    `Base manzana-entidad, comunas de ${COMUNAS} (CUT ${CODIGOS}), vía geoportal IDE MINVU (INE_CPV2024, capa 8). Valores suprimidos por el INE (control de divulgación) quedan como null.`,
  ),
  variables: (base.censo as Json).variables as string[],
  features: DATOS.flatMap((d) => (d.censo as Json).features as unknown[]),
};

// Un local o una parada en el borde de dos comunas viene en ambos archivos: cuenta una vez (gana la primera).
const unicosPorId = <T extends { id: string }>(xs: T[]): T[] => {
  const vistos = new Set<string>();
  return xs.filter((x) => !vistos.has(x.id) && vistos.add(x.id));
};

const locales = unicosPorId(DATOS.flatMap((d) => (d.osm as Json).locales as { id: string; giros: string[] }[]));
const conteo: Record<string, number> = {};
for (const l of locales) for (const g of l.giros) conteo[g] = (conteo[g] ?? 0) + 1;
export const osmUBI = {
  fuente: unir(
    comoFuente(base.osm),
    `Locales en las comunas de ${COMUNAS} con las etiquetas OSM del catálogo de giros. OSM es colaborativo: puede faltar locales o haber cerrados. Licencia ODbL.`,
  ),
  conteo,
  locales,
};

const fuenteGtfs = comoFuente(base.transporte);
export const transporteUBI = {
  fuente: unir(
    fuenteGtfs,
    (fuenteGtfs.detalle ?? "").replace("de Providencia y ~1 km alrededor", `de ${COMUNAS} y ~1 km alrededor`),
  ),
  paradas: unicosPorId(DATOS.flatMap((d) => (d.transporte as Json).paradas as { id: string }[])),
};

type Ahs = Record<string, { valorM2: number; rangoSuperficie: string | null; manzanas: number }>;
type Muestra = { manzana: string; ah: string };
// Los códigos de Área Homogénea son propios de cada comuna (el mismo código puede valer distinto en
// otra), así que los de las comunas que no son la base llevan la comuna en la clave.
const enComuna = (d: DatosComuna, ah: string) => `${ah} (${d.nombre})`;
export const sueloUBI = {
  fuente: unir(
    comoFuente(base.suelo),
    `Consultado en SII Mapas, capa «Áreas Homogéneas RAV NA 2022», en un punto interior de cada manzana del Censo 2024 de ${COMUNAS} y en el centro de cada zona de análisis de Providencia. Valores en pesos por m² de terreno, moneda del segundo semestre de 2021 (Res. Ex. SII N° 143 de 2021, anexo 1). Es valor fiscal de suelo, no precio de arriendo.`,
  ),
  ahs: {
    ...((base.suelo as Json).ahs as Ahs),
    ...Object.fromEntries(
      otras.flatMap((d) => Object.entries((d.suelo as Json).ahs as Ahs).map(([k, v]) => [enComuna(d, k), v])),
    ),
  },
  muestras: [
    ...((base.suelo as Json).muestras as Muestra[]),
    ...otras.flatMap((d) => ((d.suelo as Json).muestras as Muestra[]).map((m) => ({ ...m, ah: enComuna(d, m.ah) }))),
  ],
};
