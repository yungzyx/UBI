// Precarga de OpenStreetMap para los factores Estacionamientos, Parques y plazas, Llegar en bicicleta y
// Acceso para carga y camiones (diseño 2026-12-06-29-factores), en las comunas de scripts/datos/comunas.ts
// (+500 m alrededor de sus límites). osm-negocios.ts excluye a propósito estacionamientos y parques
// (no son negocios con los que se compita), y osm.ts no baja autopistas: por eso este archivo aparte.
// Uso: node scripts/datos/osm-extra.ts [--refrescar]
// Salida: data/osm/extra.json
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { COMUNAS } from "./comunas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const CACHE = join(import.meta.dirname, ".cache-osm");
const LISTA = Object.values(COMUNAS);
const CRUDO = join(CACHE, `overpass-extra-${LISTA.map((c) => c.slug).join("-")}.json`);
// Servidores públicos de Overpass, en orden; si uno no responde se prueba el siguiente.
const ENDPOINTS = [
  process.env.OVERPASS_URL,
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
].filter((u): u is string => Boolean(u));
const BUFFER_M = 500;
const NOMBRES = LISTA.map((c) => c.nombre).join(", ");
const CODIGOS = LISTA.map((c) => c.cut).join(", ");

const zona = (filtro: string) => `  ${filtro}(area.a);\n  ${filtro}(around.r:${BUFFER_M});`;

export const CONSULTA = `[out:json][timeout:300];
(
${LISTA.map((c) => `  rel["boundary"="administrative"]["admin_level"="8"]["name"="${c.nombre}"]["dpachile:id"="${c.cut}"];`).join("\n")}
)->.r;
.r map_to_area->.a;
(
${zona('nwr["amenity"="parking"]')}
${zona('nwr["leisure"~"^(park|playground)$"]')}
${zona('nwr["amenity"="bicycle_parking"]')}
)->.puntos;
(
${zona('way["highway"="cycleway"]')}
${zona('way["cycleway"~"^(lane|track)$"]')}
${zona('way["cycleway:left"~"^(lane|track)$"]')}
${zona('way["cycleway:right"~"^(lane|track)$"]')}
${zona('way["cycleway:both"~"^(lane|track)$"]')}
${zona('way["highway"~"^(motorway|trunk)$"]')}
)->.lineas;
.puntos out center tags;
.lineas out geom tags;`;

interface ElementoOsm {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: { lat: number; lon: number }[];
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
  for (let intento = 1; intento <= 2; intento++) {
    for (const endpoint of ENDPOINTS) {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "User-Agent": "ubi-hackathon/0.1" },
          body: new URLSearchParams({ data: CONSULTA }),
          signal: AbortSignal.timeout(240_000),
        });
        const texto = await res.text();
        const datos = res.ok ? validar(texto) : undefined;
        if (datos) {
          await writeFile(CRUDO, texto);
          console.log(`descargado de ${endpoint} (${texto.length} bytes)`);
          return datos;
        }
        console.log(`fallo ${endpoint} (HTTP ${res.status})`);
      } catch (e) {
        console.log(`fallo ${endpoint}: ${(e as Error).message}`);
      }
    }
    await new Promise((r) => setTimeout(r, 10000 * intento));
  }
  throw new Error("no se pudo descargar Overpass");
}

type Punto = [number, number];
const redondear = (n: number) => Math.round(n * 1e6) / 1e6;
const punto = (e: ElementoOsm): Punto | undefined => {
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  return lat === undefined || lon === undefined ? undefined : [redondear(lon), redondear(lat)];
};
const linea = (e: ElementoOsm): Punto[] => (e.geometry ?? []).map((g) => [redondear(g.lon), redondear(g.lat)]);
const esCiclovia = (t: Record<string, string>) =>
  t.highway === "cycleway" || ["cycleway", "cycleway:left", "cycleway:right", "cycleway:both"].some((k) => /^(lane|track)$/.test(t[k] ?? ""));

const crudo = await descargar();
const vistos = new Set<string>();
const salida = {
  fuente: {
    nombre: "OpenStreetMap vía Overpass API",
    detalle: `Estacionamientos, parques y plazas, estacionamientos de bicicletas, ciclovías y autopistas de ${NOMBRES} (códigos comunales ${CODIGOS}) más ${BUFFER_M} m alrededor de sus límites; © colaboradores de OpenStreetMap, ODbL`,
    url: "https://www.openstreetmap.org/copyright",
    fecha: crudo.osm3s?.timestamp_osm_base ?? new Date().toISOString(),
  },
  estacionamientos: [] as Punto[],
  parques: [] as Punto[],
  bicicleteros: [] as Punto[],
  ciclovias: [] as { coordenadas: Punto[] }[],
  autopistas: [] as { nombre?: string; coordenadas: Punto[] }[],
  consulta: CONSULTA,
};
for (const e of crudo.elements) {
  const id = `${e.type}/${e.id}`;
  if (vistos.has(id)) continue;
  vistos.add(id);
  const t = e.tags ?? {};
  if (e.geometry) {
    const coordenadas = linea(e);
    if (coordenadas.length < 2) continue;
    if (/^(motorway|trunk)$/.test(t.highway ?? "")) salida.autopistas.push({ ...(t.name ? { nombre: t.name } : {}), coordenadas });
    else if (esCiclovia(t)) salida.ciclovias.push({ coordenadas });
    continue;
  }
  const p = punto(e);
  if (!p) continue;
  if (t.amenity === "parking") salida.estacionamientos.push(p);
  else if (t.amenity === "bicycle_parking") salida.bicicleteros.push(p);
  else if (/^(park|playground)$/.test(t.leisure ?? "")) salida.parques.push(p);
}
await writeFile(join(RAIZ, "data", "osm", "extra.json"), JSON.stringify(salida));
console.log(
  `extra.json: ${salida.estacionamientos.length} estacionamientos, ${salida.parques.length} parques y plazas, ` +
    `${salida.bicicleteros.length} bicicleteros, ${salida.ciclovias.length} ciclovías, ${salida.autopistas.length} tramos de autopista`,
);
