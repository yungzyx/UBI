// Descarga las fuentes crudas a scripts/datos/.cache (no se commitea).
// Uso: node scripts/datos/descargar.ts
import { mkdir, writeFile, access } from "node:fs/promises";
import { join } from "node:path";

const CACHE = join(import.meta.dirname, ".cache");

export const FUENTES = {
  prc: "https://ideserver.sma.gob.cl/arcgis/rest/services/IDE/MINVU/MapServer/425/query?where=1%3D1&outFields=*&outSR=4326&returnGeometry=true&f=json",
  censo:
    "https://visor-grd.senapred.gob.cl/arcgis/rest/services/SIIE/censo2024/MapServer/4/query?where=upper(comuna)%3D%27PROVIDENCIA%27&outFields=*&outSR=4326&f=geojson",
  calles: "https://overpass-api.de/api/interpreter",
};

const CONSULTA_CALLES = `[out:json][timeout:120];
area["name"="Providencia"]["admin_level"="8"]->.a;
way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street|pedestrian)$"]["name"](area.a);
out geom tags;`;

async function existe(ruta: string) {
  try {
    await access(ruta);
    return true;
  } catch {
    return false;
  }
}

async function bajar(nombre: string, url: string, init?: RequestInit) {
  const ruta = join(CACHE, nombre);
  if (await existe(ruta)) {
    console.log(`ya existe ${nombre}`);
    return;
  }
  for (let intento = 1; intento <= 5; intento++) {
    const res = await fetch(url, { ...init, headers: { "User-Agent": "ubi-hackathon/0.1", ...(init?.headers ?? {}) } });
    const texto = await res.text();
    if (res.ok && texto.trimStart().startsWith("{")) {
      await writeFile(ruta, texto);
      console.log(`descargado ${nombre} (${texto.length} bytes)`);
      return;
    }
    console.log(`fallo ${nombre} (HTTP ${res.status}), reintento ${intento}`);
    await new Promise((r) => setTimeout(r, 5000 * intento));
  }
  throw new Error(`no se pudo descargar ${nombre}`);
}

await mkdir(CACHE, { recursive: true });
await bajar("prc-providencia-minvu.json", FUENTES.prc);
await bajar("censo2024-manzanas-providencia.geojson", FUENTES.censo);
await bajar("osm-calles-providencia.json", FUENTES.calles, {
  method: "POST",
  body: new URLSearchParams({ data: CONSULTA_CALLES }),
});
