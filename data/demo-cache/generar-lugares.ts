// Genera data/demo-cache/lugares-<comuna>.json (hoy providencia, nunoa, las-condes y la-florida): el gazetteer con el que el
// Intérprete resuelve «cerca del Metro Manuel Montt» o «cerca de Plaza Ñuñoa» a coordenadas.
// Estaciones de Metro desde data/osm/metro.json (cada estación una sola vez, asignada a la comuna que la
// contiene según data/osm/limite.json, o a la más cercana si cae en el buffer); barrios, parques e hitos con
// una consulta a Overpass por comuna. Las respuestas crudas quedan en scripts/datos/.cache-osm/ y se reutilizan.
// Uso: bun data/demo-cache/generar-lugares.ts [--refrescar]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as turf from "@turf/turf";
import type { Feature, FeatureCollection, MultiPolygon, Point } from "geojson";
import { normalizarTexto } from "@/lib/agentes/config";
import type { Fuente } from "@/lib/types";

type SlugComuna = "providencia" | "nunoa" | "las-condes" | "la-florida";

interface Lugar {
  id: string;
  nombre: string;
  tipo: "metro" | "barrio" | "hito";
  lat: number;
  lng: number;
  alias: string[];
  comuna: SlugComuna;
  fuente: Fuente;
}

interface ConfigComuna {
  nombre: string;
  cut: number;
  /** Hitos con nombre exacto en OSM que se agregan además de los barrios. */
  hitos: string[];
  /** Alias adicionales por nombre OSM (siempre se conservan). */
  aliasExtra: Record<string, string[]>;
  /**
   * Si «Barrio X Y» también responde a «X Y». En Ñuñoa no: casi todos sus barrios se llaman como una calle
   * (Suárez Mujica, Eusebio Lillo, Bernardo O'Higgins…) y «en la Avenida Suárez Mujica» no es el barrio.
   */
  aliasSinPrefijo: boolean;
}

const COMUNAS: Record<SlugComuna, ConfigComuna> = {
  providencia: {
    nombre: "Providencia",
    cut: 13123,
    hitos: [
      "Costanera Center",
      "Parque Bustamante",
      "Parque Inés de Suárez",
      "Plaza Las Lilas",
      "Parque de las Esculturas",
      "Parque Balmaceda",
      "Plaza Pedro de Valdivia",
      "Parque Uruguay",
      "Plaza Baquedano",
      "Hospital del Salvador",
    ],
    aliasExtra: { "Plaza Baquedano": ["plaza italia"] },
    aliasSinPrefijo: true,
  },
  nunoa: {
    nombre: "Ñuñoa",
    cut: 13120,
    hitos: [
      "Plaza Ñuñoa",
      "Estadio Nacional Julio Martínez Prádanos",
      "Plaza Egaña",
      "Parque Juan XXIII",
      "Plaza Zañartu",
      "Plaza Sucre",
    ],
    aliasExtra: { "Estadio Nacional Julio Martínez Prádanos": ["estadio nacional"] },
    aliasSinPrefijo: false,
  },
  "las-condes": {
    nombre: "Las Condes",
    cut: 13114,
    hitos: [
      "Parque Arauco",
      "Cenco Alto Las Condes",
      "Centro Comercial Apumanque",
      "Mall Plaza Los Dominicos",
      "Parque Araucano",
      "Parque Padre Hurtado",
      "Parque Juan Pablo II",
      "Plaza Apoquindo",
      "Plaza El Bosque",
      "Estadio San Carlos de Apoquindo",
    ],
    aliasExtra: {
      "Parque Arauco": ["mall parque arauco"],
      "Cenco Alto Las Condes": ["alto las condes", "mall alto las condes"],
      "Centro Comercial Apumanque": ["apumanque", "mall apumanque"],
      "Mall Plaza Los Dominicos": ["plaza los dominicos", "mall los dominicos"],
    },
    aliasSinPrefijo: false,
  },
  "la-florida": {
    nombre: "La Florida",
    cut: 13110,
    hitos: [
      "Mall Plaza Vespucio",
      "Mall Florida Center",
      "Parque Mahuida",
      "Parque Brasil",
      "Estadio Municipal de La Florida",
      "Plaza de La Florida",
    ],
    aliasExtra: {
      "Mall Plaza Vespucio": ["mall vespucio"],
      "Mall Florida Center": ["florida center"],
    },
    aliasSinPrefijo: false,
  },
};

const consulta = (c: ConfigComuna) => `[out:json][timeout:60];
rel["boundary"="administrative"]["admin_level"="8"]["name"="${c.nombre}"]["dpachile:id"="${c.cut}"]->.r;
.r map_to_area->.a;
(
  nwr["name"~"^(${c.hitos.join("|")})$"](area.a);
  nwr["place"~"^(neighbourhood|quarter)$"](area.a);
);
out center tags;`;

const NO_HITO = /^(parking|parking_entrance|bicycle_parking|recycling|bus_stop|platform)$/;

interface Elemento {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags: Record<string, string>;
}
interface RespuestaOverpass {
  elements: Elemento[];
  osm3s: { timestamp_osm_base: string };
}

const archivo = (ruta: string) => fileURLToPath(new URL(ruta, import.meta.url));
const CACHE = archivo("../../scripts/datos/.cache-osm/");

async function bajarOverpass(slug: SlugComuna): Promise<RespuestaOverpass> {
  const ruta = `${CACHE}lugares-${slug}.json`;
  if (!process.argv.includes("--refrescar")) {
    try {
      return JSON.parse(readFileSync(ruta, "utf8"));
    } catch {
      // sin caché: se descarga
    }
  }
  for (let intento = 1; intento <= 4; intento++) {
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "User-Agent": "ubi-hackathon/0.1", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: consulta(COMUNAS[slug]) }),
    });
    const texto = await res.text();
    if (res.ok) {
      try {
        const datos = JSON.parse(texto) as RespuestaOverpass & { remark?: string };
        if (!datos.remark) {
          mkdirSync(CACHE, { recursive: true });
          writeFileSync(`${CACHE}.gitignore`, "*\n");
          writeFileSync(ruta, texto);
          return datos;
        }
      } catch {
        // respuesta no JSON: reintento
      }
    }
    console.log(`fallo Overpass ${slug} (HTTP ${res.status}), reintento ${intento}`);
    await new Promise((r) => setTimeout(r, 10000 * intento));
  }
  throw new Error(`no se pudo descargar Overpass para ${slug}`);
}

const redondear = (v: number) => Math.round(v * 1e6) / 1e6;
const unicos = (xs: string[]) => [...new Set(xs.map(normalizarTexto))];

// Límites comunales (un feature por comuna, con `comuna` = slug) para asignar cada estación a una comuna.
const limites = JSON.parse(readFileSync(archivo("../osm/limite.json"), "utf8")) as FeatureCollection<
  MultiPolygon,
  { comuna: SlugComuna; nombre: string }
>;
function comunaDe(coord: [number, number]): SlugComuna {
  const p = turf.point(coord);
  const dentro = limites.features.find((f) => turf.booleanPointInPolygon(p, f));
  if (dentro) return dentro.properties.comuna;
  const distancias = limites.features.map((f) => ({ comuna: f.properties.comuna, d: turf.pointToPolygonDistance(p, f) }));
  return distancias.sort((a, b) => a.d - b.d)[0].comuna;
}

const metro = JSON.parse(readFileSync(archivo("../osm/metro.json"), "utf8")) as FeatureCollection<
  Point,
  { osm: string; tipo: string; nombre: string }
>;
const fuenteMetro: Fuente = {
  ...JSON.parse(readFileSync(archivo("../osm/meta.json"), "utf8")).fuente,
  detalle: "Estaciones de Metro (station=subway) de data/osm/metro.json",
};

const lugares: Lugar[] = [];
// Una estación puede venir repetida (un nodo por línea): cuenta una sola vez, la primera por id OSM.
for (const f of metro.features as Feature<Point, { osm: string; tipo: string; nombre: string }>[]) {
  if (f.properties.tipo !== "estacion") continue;
  const n = f.properties.nombre;
  if (lugares.some((l) => l.tipo === "metro" && l.nombre === `Metro ${n}`)) continue;
  const [lng, lat] = f.geometry.coordinates;
  lugares.push({
    id: f.properties.osm,
    nombre: `Metro ${n}`,
    tipo: "metro",
    lng: redondear(lng),
    lat: redondear(lat),
    alias: unicos([`metro ${n}`, `estacion ${n}`, `estacion de metro ${n}`, `estacion del metro ${n}`]),
    comuna: comunaDe([lng, lat]),
    fuente: fuenteMetro,
  });
}

const prioridad = (e: Elemento) =>
  e.tags.place ? 0 : e.tags.leisure === "park" ? 1 : e.type === "relation" ? 2 : e.type === "way" ? 3 : 4;
const fechas: Partial<Record<SlugComuna, string>> = {};
const consultas: Partial<Record<SlugComuna, string>> = {};
const aliasExtra: Record<string, string[]> = {};
for (const slug of Object.keys(COMUNAS) as SlugComuna[]) {
  const config = COMUNAS[slug];
  Object.assign(aliasExtra, config.aliasExtra);
  const overpass = await bajarOverpass(slug);
  fechas[slug] = overpass.osm3s.timestamp_osm_base;
  consultas[slug] = consulta(config);
  const fuente: Fuente = {
    nombre: "OpenStreetMap vía Overpass API",
    detalle: `Barrios (place=neighbourhood|quarter), parques e hitos con nombre dentro de ${config.nombre}; © colaboradores de OpenStreetMap, ODbL`,
    url: "https://www.openstreetmap.org/copyright",
    fecha: overpass.osm3s.timestamp_osm_base,
  };

  const porNombre = new Map<string, Elemento>();
  for (const e of overpass.elements) {
    const nombre = e.tags.name;
    const tipoOsm = e.tags.amenity ?? e.tags.highway ?? e.tags.public_transport ?? e.tags.entrance ?? "";
    if (!nombre || NO_HITO.test(tipoOsm) || e.tags.entrance) continue;
    // Calles, paraderos y estaciones homónimas de un hito (ej. «Plaza Egaña») no son el hito.
    if (e.tags.highway || e.tags.railway || e.tags.public_transport) continue;
    const previo = porNombre.get(nombre);
    if (!previo || prioridad(e) < prioridad(previo)) porNombre.set(nombre, e);
  }

  for (const [nombre, e] of [...porNombre].sort(([a], [b]) => a.localeCompare(b, "es"))) {
    const lat = e.lat ?? e.center?.lat;
    const lng = e.lon ?? e.center?.lon;
    if (lat === undefined || lng === undefined) continue;
    const id = `${e.type}/${e.id}`;
    // Un elemento en el borde de dos comunas, o un nombre repetido entre comunas, cuenta una vez.
    if (lugares.some((l) => l.id === id || normalizarTexto(l.nombre) === normalizarTexto(nombre))) continue;
    const esBarrio = Boolean(e.tags.place);
    const sinPrefijo = nombre.replace(/^Barrio\s+/, "");
    const alias = [nombre, ...(config.aliasExtra[nombre] ?? [])];
    if (esBarrio && config.aliasSinPrefijo && sinPrefijo !== nombre && sinPrefijo.includes(" ")) alias.push(sinPrefijo);
    lugares.push({
      id,
      nombre,
      tipo: esBarrio ? "barrio" : "hito",
      lat: redondear(lat),
      lng: redondear(lng),
      alias: unicos(alias),
      comuna: slug,
      fuente,
    });
  }
}

// Un alias que nombra a dos lugares, o que es el nombre pelado de una estación, solo queda en el lugar que
// se llama así (o que lo tiene como alias extra).
const estaciones = new Set(lugares.filter((l) => l.tipo === "metro").map((l) => normalizarTexto(l.nombre.replace(/^Metro /, ""))));
const duenos = new Map<string, number>();
for (const l of lugares) for (const a of l.alias) duenos.set(a, (duenos.get(a) ?? 0) + 1);
for (const l of lugares) {
  const fuertes = new Set([l.nombre, ...(aliasExtra[l.nombre] ?? [])].map(normalizarTexto));
  l.alias = l.alias.filter((a) => fuertes.has(a) || ((duenos.get(a) ?? 0) === 1 && !estaciones.has(a)));
}

for (const slug of Object.keys(COMUNAS) as SlugComuna[]) {
  const propios = lugares.filter((l) => l.comuna === slug);
  writeFileSync(
    archivo(`./lugares-${slug}.json`),
    JSON.stringify({ comuna: COMUNAS[slug].nombre, consultaOverpass: consultas[slug], lugares: propios }, null, 2) + "\n",
  );
  console.log(
    `${slug}: ${propios.length} lugares (${propios.filter((l) => l.tipo === "metro").length} estaciones de Metro), OSM ${fechas[slug]}`,
  );
}
