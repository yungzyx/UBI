// Precarga OpenStreetMap para las comunas de scripts/datos/comunas.ts (hoy Providencia y Ñuñoa): una sola
// consulta a Overpass sobre la unión de sus límites más un buffer, guardada en data/osm/.
// Uso: node scripts/datos/osm.ts [--refrescar]
// La respuesta cruda queda en scripts/datos/.cache-osm/ (no se commitea) y se reutiliza si existe.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Feature, FeatureCollection, LineString, MultiPolygon, Point, Position } from "geojson";
import { COMUNAS } from "./comunas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const SALIDA = join(RAIZ, "data", "osm");
const CACHE = join(import.meta.dirname, ".cache-osm");
const LISTA = Object.values(COMUNAS);
const CRUDO = join(CACHE, `overpass-${LISTA.map((c) => c.slug).join("-")}.json`);
const ENDPOINT = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";
const BUFFER_M = 500;

const GASTRONOMIA = "^(restaurant|fast_food|cafe|bar|pub|food_court)$";
const VIAS = "^(trunk|primary|secondary)$";

/** "Providencia y Ñuñoa" / "13123 y 13120": para los textos de fuente. */
const NOMBRES = LISTA.map((c) => c.nombre).join(" y ");
const CODIGOS = LISTA.map((c) => c.cut).join(" y ");
const RELACIONES = LISTA.map(
  (c) => `  rel["boundary"="administrative"]["admin_level"="8"]["name"="${c.nombre}"]["dpachile:id"="${c.cut}"];`,
).join("\n");

export const CONSULTA = `[out:json][timeout:240];
(
${RELACIONES}
)->.r;
.r map_to_area->.a;
(
  nwr["amenity"~"${GASTRONOMIA}"](area.a);
  nwr["amenity"~"${GASTRONOMIA}"](around.r:${BUFFER_M});
  node["railway"="subway_entrance"](area.a);
  node["railway"="subway_entrance"](around.r:${BUFFER_M});
  nwr["station"="subway"](area.a);
  nwr["station"="subway"](around.r:${BUFFER_M});
  nwr["railway"="station"](area.a);
  nwr["railway"="station"](around.r:${BUFFER_M});
  node["highway"="bus_stop"](area.a);
  node["highway"="bus_stop"](around.r:${BUFFER_M});
  nwr["public_transport"="platform"]["bus"="yes"](area.a);
  nwr["public_transport"="platform"]["bus"="yes"](around.r:${BUFFER_M});
)->.puntos;
(
  way["highway"~"${VIAS}"](area.a);
  way["highway"~"${VIAS}"](around.r:${BUFFER_M});
)->.vias;
.r out geom;
.puntos out center tags;
.vias out geom tags;`;

interface ElementoOsm {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: { lat: number; lon: number }[];
  members?: { type: string; role: string; geometry?: { lat: number; lon: number }[] }[];
  tags?: Record<string, string>;
}

const redondear = (n: number) => Math.round(n * 1e6) / 1e6;
const pos = (p: { lat: number; lon: number }): Position => [redondear(p.lon), redondear(p.lat)];

interface RespuestaOverpass {
  elements: ElementoOsm[];
  osm3s?: { timestamp_osm_base?: string };
  remark?: string;
}

/** Devuelve la respuesta si es una descarga completa; Overpass responde 200 con `remark` cuando corta por tiempo o memoria. */
function validar(texto: string): RespuestaOverpass | undefined {
  let datos: RespuestaOverpass;
  try {
    datos = JSON.parse(texto);
  } catch {
    return undefined;
  }
  if (datos.remark || !Array.isArray(datos.elements)) return undefined;
  const limites = datos.elements.filter((e) => e.type === "relation" && e.tags?.boundary === "administrative");
  if (!LISTA.every((c) => limites.some((e) => e.tags?.["dpachile:id"] === String(c.cut)))) return undefined;
  return datos;
}

async function descargar(): Promise<RespuestaOverpass> {
  const refrescar = process.argv.includes("--refrescar");
  if (!refrescar) {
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
    console.log(`fallo Overpass (HTTP ${res.status}${res.ok ? `, respuesta incompleta: ${texto.slice(0, 200)}` : ""}), reintento ${intento}`);
    await new Promise((r) => setTimeout(r, 10000 * intento));
  }
  throw new Error("no se pudo descargar Overpass");
}

function cerrarAnillos(tramos: Position[][]): Position[][] {
  const pendientes = tramos.map((t) => [...t]);
  const anillos: Position[][] = [];
  const igual = (a: Position, b: Position) => a[0] === b[0] && a[1] === b[1];
  while (pendientes.length) {
    const anillo = pendientes.shift()!;
    while (!igual(anillo[0], anillo[anillo.length - 1])) {
      const fin = anillo[anillo.length - 1];
      const i = pendientes.findIndex((t) => igual(t[0], fin) || igual(t[t.length - 1], fin));
      if (i < 0) throw new Error("el límite comunal no cierra");
      const [tramo] = pendientes.splice(i, 1);
      anillo.push(...(igual(tramo[0], fin) ? tramo : tramo.reverse()).slice(1));
    }
    anillos.push(anillo);
  }
  return anillos;
}

function limite(rel: ElementoOsm, comuna: string): Feature<MultiPolygon> {
  const tramos = (rel: ElementoOsm, rol: string) =>
    (rel.members ?? []).filter((m) => m.type === "way" && m.role === rol && m.geometry).map((m) => m.geometry!.map(pos));
  const externos = cerrarAnillos(tramos(rel, "outer"));
  if (tramos(rel, "inner").length) throw new Error("el límite trae anillos interiores: revisar");
  return {
    type: "Feature",
    properties: { osm: `relation/${rel.id}`, nombre: rel.tags?.name, adminLevel: rel.tags?.admin_level, comuna },
    geometry: { type: "MultiPolygon", coordinates: externos.map((a) => [a]) },
  };
}

function punto(e: ElementoOsm): Position | undefined {
  if (e.lat !== undefined && e.lon !== undefined) return pos({ lat: e.lat, lon: e.lon });
  if (e.center) return pos(e.center);
  return undefined;
}

function puntoFeature(e: ElementoOsm, props: Record<string, string | undefined>): Feature<Point> | undefined {
  const c = punto(e);
  if (!c) return undefined;
  const properties = Object.fromEntries(Object.entries({ osm: `${e.type}/${e.id}`, ...props }).filter(([, v]) => v !== undefined));
  return { type: "Feature", properties, geometry: { type: "Point", coordinates: c } };
}

function coleccion<G extends Point | LineString | MultiPolygon>(features: (Feature<G> | undefined)[]): FeatureCollection<G> {
  const lista = features.filter((f): f is Feature<G> => f !== undefined);
  lista.sort((a, b) => String(a.properties?.osm).localeCompare(String(b.properties?.osm)));
  return { type: "FeatureCollection", features: lista };
}

const crudo = await descargar();
const elementos = crudo.elements;
const relaciones = elementos.filter((e) => e.type === "relation" && e.tags?.boundary === "administrative");
if (relaciones.length !== LISTA.length) throw new Error(`se esperaban ${LISTA.length} límites comunales y llegaron ${relaciones.length}`);
// Un feature por comuna, en el orden de COMUNAS (Providencia primero: la UI dibuja features[0]).
const limites: Feature<MultiPolygon>[] = LISTA.map((c) => {
  const rel = relaciones.find((e) => e.tags?.["dpachile:id"] === String(c.cut));
  if (!rel) throw new Error(`falta el límite de ${c.nombre} (${c.cut})`);
  return limite(rel, c.slug);
});
const tags = (e: ElementoOsm) => e.tags ?? {};
const esGastro = (e: ElementoOsm) => new RegExp(GASTRONOMIA).test(tags(e).amenity ?? "");
const esMetroEntrada = (e: ElementoOsm) => tags(e).railway === "subway_entrance";
const esMetroEstacion = (e: ElementoOsm) =>
  tags(e).station === "subway" || (tags(e).railway === "station" && /metro/i.test(tags(e).network ?? ""));
const esParadero = (e: ElementoOsm) =>
  tags(e).highway === "bus_stop" || (tags(e).public_transport === "platform" && tags(e).bus === "yes");
const esVia = (e: ElementoOsm) => e.type === "way" && new RegExp(VIAS).test(tags(e).highway ?? "") && e.geometry;

const gastronomia = coleccion(elementos.filter(esGastro).map((e) => puntoFeature(e, { amenity: tags(e).amenity, nombre: tags(e).name })));
const metro = coleccion(
  elementos
    .filter((e) => esMetroEntrada(e) || esMetroEstacion(e))
    .map((e) =>
      puntoFeature(e, {
        tipo: esMetroEntrada(e) ? "entrada" : "estacion",
        nombre: tags(e).name,
        red: tags(e).network,
      }),
    ),
);
const paraderos = coleccion(
  elementos.filter((e) => esParadero(e) && !esMetroEntrada(e)).map((e) => puntoFeature(e, { nombre: tags(e).name, ref: tags(e).ref })),
);
const vias = coleccion<LineString>(
  elementos.filter(esVia).map((e) => ({
    type: "Feature",
    properties: Object.fromEntries(
      Object.entries({ osm: `way/${e.id}`, highway: tags(e).highway, nombre: tags(e).name }).filter(([, v]) => v !== undefined),
    ),
    geometry: { type: "LineString", coordinates: e.geometry!.map(pos) },
  })),
);

const fecha = crudo.osm3s?.timestamp_osm_base ?? new Date().toISOString();
const archivos = {
  "limite.json": { type: "FeatureCollection", features: limites } as FeatureCollection<MultiPolygon>,
  "gastronomia.json": gastronomia,
  "metro.json": metro,
  "paraderos.json": paraderos,
  "vias-principales.json": vias,
};
const meta = {
  fuente: {
    nombre: "OpenStreetMap vía Overpass API",
    detalle: `${NOMBRES} (relaciones admin_level=8, códigos comunales ${CODIGOS}) más ${BUFFER_M} m alrededor de sus límites; © colaboradores de OpenStreetMap, ODbL`,
    url: "https://www.openstreetmap.org/copyright",
    fecha,
  },
  endpoint: ENDPOINT,
  bufferMetros: BUFFER_M,
  comunas: LISTA.map((c) => ({ slug: c.slug, nombre: c.nombre, cut: c.cut })),
  consulta: CONSULTA,
  archivos: Object.fromEntries(Object.entries(archivos).map(([k, v]) => [k, v.features.length])),
};

await mkdir(SALIDA, { recursive: true });
for (const [nombre, fc] of Object.entries(archivos)) {
  await writeFile(join(SALIDA, nombre), JSON.stringify(fc) + "\n");
}
await writeFile(join(SALIDA, "meta.json"), JSON.stringify(meta, null, 2) + "\n");
console.log(meta.archivos, "fecha OSM", fecha);
