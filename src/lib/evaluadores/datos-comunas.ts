// Datos de los evaluadores de UBIA-9 para todas las comunas cargadas (Providencia y Ñuñoa), unidos en un
// solo conjunto por fuente. Unirlos (en vez de elegir por comuna) hace que una zona cerca del límite vea
// también la población, los locales, los paraderos y el suelo del otro lado.
import censoProvidencia from "../../../data/demanda/providencia-manzanas.json";
import censoNunoa from "../../../data/demanda/nunoa-manzanas.json";
import osmProvidencia from "../../../data/competencia/providencia-osm.json";
import osmNunoa from "../../../data/competencia/nunoa-osm.json";
import transporteProvidencia from "../../../data/accesibilidad/providencia-transporte.json";
import transporteNunoa from "../../../data/accesibilidad/nunoa-transporte.json";
import sueloProvidencia from "../../../data/costo/providencia-suelo.json";
import sueloNunoa from "../../../data/costo/nunoa-suelo.json";
import type { Fuente } from "@/lib/types";

const COMUNAS = "Providencia y Ñuñoa";

/** Misma fuente para ambas comunas: se conserva su nombre, url y fecha, y el detalle nombra las dos. */
function unir(a: Fuente, detalle: string): Fuente {
  return { ...a, detalle };
}

type Json = Record<string, unknown>;
const comoFuente = (x: unknown) => (x as Json).fuente as Fuente;

export const censoUBI = {
  fuente: unir(
    comoFuente(censoProvidencia),
    `Base manzana-entidad, comunas de ${COMUNAS} (CUT 13123 y 13120), vía geoportal IDE MINVU (INE_CPV2024, capa 8). Valores suprimidos por el INE (control de divulgación) quedan como null.`,
  ),
  variables: (censoProvidencia as Json).variables as string[],
  features: [...(censoProvidencia as Json).features as unknown[], ...(censoNunoa as Json).features as unknown[]],
};

const localesP = (osmProvidencia as Json).locales as { id: string; giros: string[] }[];
const localesN = (osmNunoa as Json).locales as { id: string; giros: string[] }[];
const idsP = new Set(localesP.map((l) => l.id));
const locales = [...localesP, ...localesN.filter((l) => !idsP.has(l.id))];
const conteo: Record<string, number> = {};
for (const l of locales) for (const g of l.giros) conteo[g] = (conteo[g] ?? 0) + 1;
export const osmUBI = {
  fuente: unir(
    comoFuente(osmProvidencia),
    `Locales en las comunas de ${COMUNAS} con las etiquetas OSM del catálogo de giros. OSM es colaborativo: puede faltar locales o haber cerrados. Licencia ODbL.`,
  ),
  conteo,
  locales,
};

const paradasP = (transporteProvidencia as Json).paradas as { id: string }[];
const paradasN = (transporteNunoa as Json).paradas as { id: string }[];
const idsParadas = new Set(paradasP.map((p) => p.id));
const fuenteGtfs = comoFuente(transporteProvidencia);
export const transporteUBI = {
  fuente: unir(
    fuenteGtfs,
    (fuenteGtfs.detalle ?? "").replace("de Providencia y ~1 km alrededor", `de ${COMUNAS} y ~1 km alrededor`),
  ),
  paradas: [...paradasP, ...paradasN.filter((p) => !idsParadas.has(p.id))],
};

type Ahs = Record<string, { valorM2: number; rangoSuperficie: string | null; manzanas: number }>;
type Muestra = { manzana: string; ah: string };
// Los códigos de Área Homogénea son propios de cada comuna (el mismo código puede valer distinto en
// otra), así que los de Ñuñoa llevan la comuna en la clave.
const enNunoa = (ah: string) => `${ah} (Ñuñoa)`;
const ahsN = Object.fromEntries(Object.entries((sueloNunoa as Json).ahs as Ahs).map(([k, v]) => [enNunoa(k), v]));
export const sueloUBI = {
  fuente: unir(
    comoFuente(sueloProvidencia),
    `Consultado en SII Mapas, capa «Áreas Homogéneas RAV NA 2022», en un punto interior de cada manzana del Censo 2024 de ${COMUNAS} y en el centro de cada zona de análisis de Providencia. Valores en pesos por m² de terreno, moneda del segundo semestre de 2021 (Res. Ex. SII N° 143 de 2021, anexo 1). Es valor fiscal de suelo, no precio de arriendo.`,
  ),
  ahs: { ...((sueloProvidencia as Json).ahs as Ahs), ...ahsN },
  muestras: [
    ...((sueloProvidencia as Json).muestras as Muestra[]),
    ...((sueloNunoa as Json).muestras as Muestra[]).map((m) => ({ ...m, ah: enNunoa(m.ah) })),
  ],
};
