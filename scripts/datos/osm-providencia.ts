// Baja de OpenStreetMap (Overpass API) los locales de Providencia que corresponden a algún giro del
// catálogo (data/giros/catalogo.json, campo `osm`) y los guarda en data/competencia/providencia-osm.json.
// No hay lista de giros fija aquí: las etiquetas salen del catálogo, así que un giro nuevo solo requiere
// agregar sus etiquetas OSM allí y volver a correr este script.
// Uso:
//   node scripts/datos/osm-providencia.ts              usa la copia en caché si existe
//   node scripts/datos/osm-providencia.ts --refrescar  vuelve a consultar Overpass
// La respuesta cruda queda en scripts/datos/.cache-osm/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const OVERPASS = "https://overpass-api.de/api/interpreter";
/** Caja de la comuna (sur, oeste, norte, este): hay otras "Providencia" en OSM (por ejemplo, en Perú). */
export const CAJA_PROVIDENCIA = "-33.46,-70.65,-33.40,-70.57";
const RAIZ = join(import.meta.dirname, "..", "..");
const CATALOGO = join(RAIZ, "data", "giros", "catalogo.json");
const CACHE = join(import.meta.dirname, ".cache-osm", "providencia.json");
const SALIDA = join(RAIZ, "data", "competencia", "providencia-osm.json");

interface ElementoOsm {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

type Catalogo = { giros: { id: string; osm: string[] }[] };

/** Etiqueta "k=v" → giros del catálogo que la usan. */
export function indiceEtiquetas(catalogo: Catalogo): Map<string, string[]> {
  const indice = new Map<string, string[]>();
  for (const g of catalogo.giros) {
    for (const t of g.osm) indice.set(t, [...(indice.get(t) ?? []), g.id]);
  }
  return indice;
}

export function consulta(etiquetas: string[]): string {
  const filtros = etiquetas
    .map((t) => {
      const [k, v] = t.split("=");
      return `  nwr["${k}"="${v}"](area.p)(${CAJA_PROVIDENCIA});`;
    })
    .join("\n");
  return `[out:json][timeout:180];
area["name"="Providencia"]["admin_level"="8"]["boundary"="administrative"]->.p;
(
${filtros}
);
out center tags;`;
}

/** Giros de un elemento OSM según sus etiquetas (puede ser más de uno). */
export function girosDeElemento(tags: Record<string, string>, indice: Map<string, string[]>): string[] {
  const giros = new Set<string>();
  for (const [k, v] of Object.entries(tags)) for (const g of indice.get(`${k}=${v}`) ?? []) giros.add(g);
  return [...giros].sort();
}

async function main() {
  const catalogo = JSON.parse(await readFile(CATALOGO, "utf8")) as Catalogo;
  const indice = indiceEtiquetas(catalogo);

  let crudo: { elements: ElementoOsm[]; osm3s?: { timestamp_osm_base?: string } };
  if (!process.argv.includes("--refrescar") && existsSync(CACHE)) {
    crudo = JSON.parse(await readFile(CACHE, "utf8"));
  } else {
    const res = await fetch(OVERPASS, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "UBI datos (hackathon)" },
      body: new URLSearchParams({ data: consulta([...indice.keys()]) }),
    });
    if (!res.ok) throw new Error(`Overpass respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
    crudo = await res.json();
    await mkdir(join(CACHE, ".."), { recursive: true });
    await writeFile(CACHE, JSON.stringify(crudo));
  }

  const locales = crudo.elements
    .map((e) => {
      const lat = e.lat ?? e.center?.lat;
      const lon = e.lon ?? e.center?.lon;
      const giros = girosDeElemento(e.tags ?? {}, indice);
      if (lat === undefined || lon === undefined || giros.length === 0) return undefined;
      return {
        id: `${e.type}/${e.id}`,
        nombre: e.tags?.name ?? null,
        giros,
        coordenadas: [Number(lon.toFixed(6)), Number(lat.toFixed(6))] as [number, number],
      };
    })
    .filter((x) => x !== undefined)
    .sort((a, b) => a.id.localeCompare(b.id));

  const conteo: Record<string, number> = {};
  for (const l of locales) for (const g of l.giros) conteo[g] = (conteo[g] ?? 0) + 1;

  await mkdir(join(SALIDA, ".."), { recursive: true });
  await writeFile(
    SALIDA,
    JSON.stringify({
      fuente: {
        nombre: "OpenStreetMap (colaboradores de OSM), vía Overpass API",
        detalle:
          "Locales en la comuna de Providencia con las etiquetas OSM del catálogo de giros. OSM es colaborativo: puede faltar locales o haber cerrados. Licencia ODbL.",
        url: "https://www.openstreetmap.org/copyright",
        fecha: (crudo.osm3s?.timestamp_osm_base ?? new Date().toISOString()).slice(0, 10),
      },
      conteo,
      locales,
    }) + "\n",
  );
  console.log(`${locales.length} locales → ${SALIDA}`);
  console.log(conteo);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await main();
