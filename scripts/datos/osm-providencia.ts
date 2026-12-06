// Baja de OpenStreetMap (Overpass API) los locales de una comuna que corresponden a algún giro del
// catálogo (data/giros/catalogo.json, campo `osm`) y los guarda en data/competencia/<comuna>-osm.json.
// No hay lista de giros fija aquí: las etiquetas salen del catálogo, así que un giro nuevo solo requiere
// agregar sus etiquetas OSM allí y volver a correr este script.
// Uso:
//   node scripts/datos/osm-providencia.ts              usa la copia en caché si existe
//   node scripts/datos/osm-providencia.ts --refrescar  vuelve a consultar Overpass
//   node scripts/datos/osm-providencia.ts --comuna nunoa   otra comuna de scripts/datos/comunas.ts
// La respuesta cruda queda en scripts/datos/.cache-osm/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Comuna, cajaComuna, comunaDeArgs } from "./comunas.ts";

const OVERPASS = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";
/** Caja de la comuna (sur, oeste, norte, este): hay otras "Providencia" en OSM (por ejemplo, en Perú). */
export const CAJA_PROVIDENCIA = "-33.46,-70.65,-33.40,-70.57";
const COMUNA = comunaDeArgs();
const RAIZ = join(import.meta.dirname, "..", "..");
const CATALOGO = join(RAIZ, "data", "giros", "catalogo.json");
const CACHE = join(import.meta.dirname, ".cache-osm", `${COMUNA.slug}.json`);
const SALIDA = join(RAIZ, "data", "competencia", `${COMUNA.slug}-osm.json`);

/**
 * Caja Overpass (sur, oeste, norte, este) de la comuna. Providencia conserva su caja histórica; las demás
 * usan la de sus manzanas del Censo más 300 m (el área administrativa ya recorta al límite real).
 */
export function cajaOverpass(c: Comuna): string {
  if (c.slug === "providencia") return CAJA_PROVIDENCIA;
  const [o, s, e, n] = cajaComuna(c, 300);
  return `${s},${o},${n},${e}`;
}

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

export function consulta(etiquetas: string[], comuna: Comuna = COMUNA): string {
  const caja = cajaOverpass(comuna);
  const filtros = etiquetas
    .map((t) => {
      const [k, v] = t.split("=");
      return `  nwr["${k}"="${v}"](area.p)(${caja});`;
    })
    .join("\n");
  return `[out:json][timeout:180];
area["name"="${comuna.nombre}"]["admin_level"="8"]["boundary"="administrative"]->.p;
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
          `Locales en la comuna de ${COMUNA.nombre} con las etiquetas OSM del catálogo de giros. OSM es colaborativo: puede faltar locales o haber cerrados. Licencia ODbL.`,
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
