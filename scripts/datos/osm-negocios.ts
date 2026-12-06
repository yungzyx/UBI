// Precarga de OpenStreetMap con TODOS los negocios y servicios de las comunas de scripts/datos/comunas.ts
// (hoy Providencia y Ñuñoa, unión de ambas +500 m), para que el
// evaluador de Competencia funcione con cualquier giro (no solo gastronomía).
// Uso: node scripts/datos/osm-negocios.ts [--refrescar]
// Salida: data/osm/negocios.json (puntos con su etiqueta principal "clave=valor") y data/osm/negocios-meta.json
// (fuente, consulta y conteo por etiqueta; el conteo es el catálogo de etiquetas que puede elegir el Intérprete).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Feature, FeatureCollection, Point } from "geojson";
import { COMUNAS } from "./comunas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const SALIDA = join(RAIZ, "data", "osm");
const CACHE = join(import.meta.dirname, ".cache-osm");
const LISTA = Object.values(COMUNAS);
const CRUDO = join(CACHE, `overpass-negocios-${LISTA.map((c) => c.slug).join("-")}.json`);
const ENDPOINT = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";
const BUFFER_M = 500;
const NOMBRES = LISTA.map((c) => c.nombre).join(" y ");
const CODIGOS = LISTA.map((c) => c.cut).join(" y ");

/** Claves OSM que describen un negocio o servicio. El orden define la etiqueta principal de cada punto. */
export const CLAVES = ["shop", "amenity", "healthcare", "craft", "office", "leisure", "tourism"] as const;

/** Valores que no son un negocio con el que se compita (mobiliario, estacionamientos, etc.). */
const EXCLUIDOS: Record<string, RegExp> = {
  amenity:
    /^(bench|waste_basket|waste_disposal|recycling|parking|parking_space|parking_entrance|bicycle_parking|motorcycle_parking|vending_machine|drinking_water|toilets|shelter|fountain|post_box|telephone|clock|bicycle_rental|charging_station|grit_bin|letter_box|loading_dock|atm|taxi|bus_station|car_sharing|watering_place|hunting_stand|lounger|give_box|public_bookcase|photo_booth|ticket_validator|compressed_air|water_point|smoking_area|table|feeding_place|dog_toilet|weighbridge|yes)$/,
  leisure:
    /^(park|playground|garden|swimming_pool|pitch|picnic_table|nature_reserve|common|dog_park|track|outdoor_seating|firepit|bleachers|bandstand|yes)$/,
  tourism: /^(artwork|viewpoint|information|picnic_site|attraction|yes)$/,
  office: /^(yes)$/,
  shop: /^(yes|no|vacant)$/,
  craft: /^(yes)$/,
  healthcare: /^(yes)$/,
};

export const CONSULTA = `[out:json][timeout:300];
(
${LISTA.map((c) => `  rel["boundary"="administrative"]["admin_level"="8"]["name"="${c.nombre}"]["dpachile:id"="${c.cut}"];`).join("\n")}
)->.r;
.r map_to_area->.a;
(
${CLAVES.map((k) => `  nwr["${k}"](area.a);\n  nwr["${k}"](around.r:${BUFFER_M});`).join("\n")}
);
out center tags;`;

interface ElementoOsm {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface RespuestaOverpass {
  elements: ElementoOsm[];
  osm3s?: { timestamp_osm_base?: string };
  remark?: string;
}

function validar(texto: string): RespuestaOverpass | undefined {
  try {
    const datos = JSON.parse(texto) as RespuestaOverpass;
    if (datos.remark || !Array.isArray(datos.elements) || datos.elements.length === 0) return undefined;
    return datos;
  } catch {
    return undefined;
  }
}

async function descargar(): Promise<RespuestaOverpass> {
  if (!process.argv.includes("--refrescar")) {
    const cache = await readFile(CRUDO, "utf8").then(validar, () => undefined);
    if (cache) return cache;
  }
  await mkdir(CACHE, { recursive: true });
  await writeFile(join(CACHE, ".gitignore"), "*\n");
  for (let intento = 1; intento <= 4; intento++) {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "User-Agent": "ubi-hackathon/0.1" },
      body: new URLSearchParams({ data: CONSULTA }),
    });
    const texto = await res.text();
    const datos = res.ok ? validar(texto) : undefined;
    if (datos) {
      await writeFile(CRUDO, texto);
      console.log(`descargado Overpass (${texto.length} bytes)`);
      return datos;
    }
    console.log(`fallo Overpass (HTTP ${res.status}), reintento ${intento}`);
    await new Promise((r) => setTimeout(r, 10000 * intento));
  }
  throw new Error("no se pudo descargar Overpass");
}

const redondear = (n: number) => Math.round(n * 1e6) / 1e6;

/** Etiqueta principal "clave=valor" del elemento, o undefined si no es un negocio o servicio. */
export function etiquetaPrincipal(tags: Record<string, string>): string | undefined {
  for (const clave of CLAVES) {
    const valor = tags[clave]?.trim();
    if (!valor || valor.includes(";")) continue;
    if (EXCLUIDOS[clave]?.test(valor)) continue;
    return `${clave}=${valor}`;
  }
  return undefined;
}

const crudo = await descargar();
const vistos = new Set<string>();
const features: Feature<Point, { osm: string; etiqueta: string; nombre?: string }>[] = [];
for (const e of crudo.elements) {
  const tags = e.tags ?? {};
  const etiqueta = etiquetaPrincipal(tags);
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  const osm = `${e.type}/${e.id}`;
  if (!etiqueta || lat === undefined || lon === undefined || vistos.has(osm)) continue;
  vistos.add(osm);
  features.push({
    type: "Feature",
    properties: { osm, etiqueta, ...(tags.name ? { nombre: tags.name } : {}) },
    geometry: { type: "Point", coordinates: [redondear(lon), redondear(lat)] },
  });
}
features.sort((a, b) => a.properties.osm.localeCompare(b.properties.osm));
const negocios: FeatureCollection<Point> = { type: "FeatureCollection", features };

const conteo: Record<string, number> = {};
for (const f of features) conteo[f.properties.etiqueta] = (conteo[f.properties.etiqueta] ?? 0) + 1;
const etiquetas = Object.fromEntries(Object.entries(conteo).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));

const fecha = crudo.osm3s?.timestamp_osm_base ?? new Date().toISOString();
const meta = {
  fuente: {
    nombre: "OpenStreetMap vía Overpass API",
    detalle: `Negocios y servicios (${CLAVES.join(", ")}) de ${NOMBRES} (códigos comunales ${CODIGOS}) más ${BUFFER_M} m alrededor de sus límites; © colaboradores de OpenStreetMap, ODbL`,
    url: "https://www.openstreetmap.org/copyright",
    fecha,
  },
  endpoint: ENDPOINT,
  bufferMetros: BUFFER_M,
  comunas: LISTA.map((c) => ({ slug: c.slug, nombre: c.nombre, cut: c.cut })),
  consulta: CONSULTA,
  total: features.length,
  etiquetas,
};

await mkdir(SALIDA, { recursive: true });
await writeFile(join(SALIDA, "negocios.json"), JSON.stringify(negocios) + "\n");
await writeFile(join(SALIDA, "negocios-meta.json"), JSON.stringify(meta, null, 2) + "\n");
console.log(`${features.length} negocios, ${Object.keys(etiquetas).length} etiquetas, fecha OSM ${fecha}`);
