// Baja las manzanas del Censo de Población y Vivienda 2024 (INE) de una comuna desde el geoportal del
// MINVU (ArcGIS REST, INE_CPV2024, capa 8) y las guarda en data/demanda/<comuna>-manzanas.json.
// Solo conserva las variables que usan los públicos de data/demanda/publicos.json.
// Uso:
//   node scripts/datos/censo-providencia.ts              usa la copia en caché si existe
//   node scripts/datos/censo-providencia.ts --refrescar  vuelve a consultar el geoportal
//   node scripts/datos/censo-providencia.ts --comuna nunoa   otra comuna de scripts/datos/comunas.ts
// La respuesta cruda queda en scripts/datos/.cache-censo/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { comunaDeArgs } from "./comunas.ts";

const CAPA = "https://geoide.minvu.cl/server2/rest/services/INE_CPV2024/MapServer/8";
const COMUNA = comunaDeArgs();
const CACHE = join(import.meta.dirname, ".cache-censo", `manzanas-${COMUNA.slug}.geojson`);
const SALIDA = join(import.meta.dirname, "..", "..", "data", "demanda", `${COMUNA.slug}-manzanas.json`);

/** Variables censales que se guardan. Agregar aquí si un público nuevo necesita otra. */
export const VARIABLES = [
  "n_per",
  "n_edad_0_5",
  "n_edad_6_13",
  "n_edad_14_17",
  "n_edad_18_24",
  "n_edad_25_44",
  "n_edad_45_59",
  "n_edad_60_mas",
  "n_hog",
  "n_hog_menores",
  "n_hog_60",
  "n_hog_unipersonales",
  "n_asistencia_parv",
  "n_asistencia_basica",
  "n_asistencia_media",
  "n_asistencia_superior",
  "n_ocupado",
  "n_vp",
] as const;

type Crudo = { features: Feature<Polygon | MultiPolygon, Record<string, string | number | null>>[] };

async function bajar(): Promise<Crudo> {
  const features: Crudo["features"] = [];
  for (let offset = 0; ; offset += 1000) {
    const url = new URL(`${CAPA}/query`);
    url.search = new URLSearchParams({
      where: `CUT=${COMUNA.cut}`,
      outFields: ["MANZENT", ...VARIABLES].join(","),
      outSR: "4326",
      orderByFields: "OBJECTID",
      resultOffset: String(offset),
      resultRecordCount: "1000",
      f: "geojson",
    }).toString();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`MINVU respondió ${res.status}`);
    const pagina = (await res.json()) as Partial<Crudo> & { error?: unknown };
    if (!pagina.features) throw new Error(`Respuesta inesperada: ${JSON.stringify(pagina).slice(0, 300)}`);
    features.push(...pagina.features);
    if (pagina.features.length < 1000) break;
  }
  return { features };
}

async function main() {
  let crudo: Crudo;
  if (!process.argv.includes("--refrescar") && existsSync(CACHE)) {
    crudo = JSON.parse(await readFile(CACHE, "utf8"));
  } else {
    crudo = await bajar();
    await mkdir(join(CACHE, ".."), { recursive: true });
    await writeFile(CACHE, JSON.stringify(crudo));
  }

  let suprimidos = 0;
  const manzanas = crudo.features
    .filter((f) => f.geometry)
    .map((f) => {
      const variables: Record<string, number | null> = {};
      for (const v of VARIABLES) {
        const x = f.properties[v];
        // El INE suprime valores por control de divulgación: quedan null, no 0.
        variables[v] = typeof x === "number" && x >= 0 ? x : null;
        if (variables[v] === null) suprimidos++;
      }
      const geo = turf.truncate(f, { precision: 6 });
      return {
        type: "Feature" as const,
        id: String(f.properties.MANZENT),
        geometry: geo.geometry,
        properties: variables,
      };
    });

  const total = manzanas.reduce((s, m) => s + (m.properties.n_per ?? 0), 0);
  await mkdir(join(SALIDA, ".."), { recursive: true });
  await writeFile(
    SALIDA,
    JSON.stringify({
      type: "FeatureCollection",
      fuente: {
        nombre: "Censo de Población y Vivienda 2024, INE",
        detalle: `Base manzana-entidad, comuna de ${COMUNA.nombre} (CUT ${COMUNA.cut}), vía geoportal IDE MINVU (INE_CPV2024, capa 8). Valores suprimidos por el INE (control de divulgación) quedan como null.`,
        url: CAPA,
        fecha: new Date().toISOString().slice(0, 10),
      },
      variables: VARIABLES,
      features: manzanas,
    }) + "\n",
  );
  console.log(`${manzanas.length} manzanas, ${total} personas, ${suprimidos} valores suprimidos → ${SALIDA}`);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await main();
