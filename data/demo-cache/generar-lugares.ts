// Genera data/demo-cache/lugares-providencia.json: el gazetteer con el que el Intérprete resuelve
// «cerca del Metro Manuel Montt» a coordenadas. Estaciones de Metro desde data/osm/metro.json;
// barrios, parques e hitos con una consulta a Overpass (o desde un JSON crudo ya bajado).
// Uso: bun data/demo-cache/generar-lugares.ts [respuesta-overpass.json]
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { normalizarTexto } from "@/lib/agentes/config";
import type { Fuente } from "@/lib/types";

interface Lugar {
  id: string;
  nombre: string;
  tipo: "metro" | "barrio" | "hito";
  lat: number;
  lng: number;
  alias: string[];
  fuente: Fuente;
}

const CONSULTA = `[out:json][timeout:60];
rel["boundary"="administrative"]["admin_level"="8"]["name"="Providencia"]["dpachile:id"="13123"]->.r;
.r map_to_area->.a;
(
  nwr["name"~"^(Costanera Center|Parque Bustamante|Parque Inés de Suárez|Plaza Las Lilas|Parque de las Esculturas|Parque Balmaceda|Plaza Pedro de Valdivia|Parque Uruguay|Plaza Baquedano|Hospital del Salvador)$"](area.a);
  nwr["place"~"^(neighbourhood|quarter)$"](area.a);
);
out center tags;`;

const ALIAS_EXTRA: Record<string, string[]> = { "Plaza Baquedano": ["plaza italia"] };
const NO_HITO = /^(parking|parking_entrance|bicycle_parking|recycling|bus_stop|platform)$/;

interface Elemento {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags: Record<string, string>;
}

const archivo = (ruta: string) => fileURLToPath(new URL(ruta, import.meta.url));

async function bajarOverpass(): Promise<{ elements: Elemento[]; osm3s: { timestamp_osm_base: string } }> {
  const crudo = process.argv[2];
  if (crudo) return JSON.parse(readFileSync(crudo, "utf8"));
  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "User-Agent": "ubi-hackathon/0.1", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ data: CONSULTA }),
  });
  if (!res.ok) throw new Error(`Overpass respondió ${res.status}`);
  return res.json();
}

const redondear = (v: number) => Math.round(v * 1e6) / 1e6;
const unicos = (xs: string[]) => [...new Set(xs.map(normalizarTexto))];

const metro = JSON.parse(readFileSync(archivo("../osm/metro.json"), "utf8"));
const fuenteMetro: Fuente = {
  ...JSON.parse(readFileSync(archivo("../osm/meta.json"), "utf8")).fuente,
  detalle: "Estaciones de Metro (station=subway) de data/osm/metro.json",
};

const lugares: Lugar[] = [];
for (const f of metro.features) {
  if (f.properties.tipo !== "estacion") continue;
  const n: string = f.properties.nombre;
  if (lugares.some((l) => l.tipo === "metro" && l.nombre === `Metro ${n}`)) continue;
  lugares.push({
    id: f.properties.osm,
    nombre: `Metro ${n}`,
    tipo: "metro",
    lng: redondear(f.geometry.coordinates[0]),
    lat: redondear(f.geometry.coordinates[1]),
    alias: unicos([`metro ${n}`, `estacion ${n}`, `estacion de metro ${n}`, `estacion del metro ${n}`]),
    fuente: fuenteMetro,
  });
}

const overpass = await bajarOverpass();
const fuenteOverpass: Fuente = {
  nombre: "OpenStreetMap vía Overpass API",
  detalle: "Barrios (place=neighbourhood|quarter), parques e hitos con nombre dentro de Providencia; © colaboradores de OpenStreetMap, ODbL",
  url: "https://www.openstreetmap.org/copyright",
  fecha: overpass.osm3s.timestamp_osm_base,
};

const prioridad = (e: Elemento) =>
  e.tags.place ? 0 : e.tags.leisure === "park" ? 1 : e.type === "relation" ? 2 : e.type === "way" ? 3 : 4;
const porNombre = new Map<string, Elemento>();
for (const e of overpass.elements) {
  const nombre = e.tags.name;
  const tipoOsm = e.tags.amenity ?? e.tags.highway ?? e.tags.public_transport ?? e.tags.entrance ?? "";
  if (!nombre || NO_HITO.test(tipoOsm) || e.tags.entrance) continue;
  const previo = porNombre.get(nombre);
  if (!previo || prioridad(e) < prioridad(previo)) porNombre.set(nombre, e);
}

for (const [nombre, e] of [...porNombre].sort(([a], [b]) => a.localeCompare(b, "es"))) {
  const lat = e.lat ?? e.center?.lat;
  const lng = e.lon ?? e.center?.lon;
  if (lat === undefined || lng === undefined) continue;
  const esBarrio = Boolean(e.tags.place);
  const sinPrefijo = nombre.replace(/^Barrio\s+/, "");
  const alias = [nombre, ...(ALIAS_EXTRA[nombre] ?? [])];
  if (esBarrio && sinPrefijo !== nombre && sinPrefijo.includes(" ")) alias.push(sinPrefijo);
  lugares.push({
    id: `${e.type}/${e.id}`,
    nombre,
    tipo: esBarrio ? "barrio" : "hito",
    lat: redondear(lat),
    lng: redondear(lng),
    alias: unicos(alias),
    fuente: fuenteOverpass,
  });
}

const estaciones = new Set(lugares.filter((l) => l.tipo === "metro").map((l) => normalizarTexto(l.nombre.replace(/^Metro /, ""))));
const duenos = new Map<string, number>();
for (const l of lugares) for (const a of l.alias) duenos.set(a, (duenos.get(a) ?? 0) + 1);
for (const l of lugares) {
  const fuertes = new Set([l.nombre, ...(ALIAS_EXTRA[l.nombre] ?? [])].map(normalizarTexto));
  l.alias = l.alias.filter((a) => fuertes.has(a) || ((duenos.get(a) ?? 0) === 1 && !estaciones.has(a)));
}

writeFileSync(
  archivo("./lugares-providencia.json"),
  JSON.stringify({ comuna: "Providencia", consultaOverpass: CONSULTA, lugares }, null, 2) + "\n",
);
console.log(`${lugares.length} lugares (${lugares.filter((l) => l.tipo === "metro").length} estaciones de Metro)`);
