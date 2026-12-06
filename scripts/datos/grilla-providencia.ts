// Genera las zonas de análisis de Providencia y las guarda en data/zonas/providencia.json como Zona[]
// (contrato de src/lib/types.ts).
//
// Modo por defecto (PRC): cada polígono edificable de la capa del PRC del MINVU
// (data/normativa/providencia/zonas.json) es una zona de análisis, con su `zonaPRC`. Así cada zona tiene
// una sola regla normativa y no hay mezcla. Parques, plazas, espacio público y AVC no admiten locales y
// quedan fuera.
//
// Modo hexágonos (--hex <lado en m>): grilla hexagonal recortada al límite comunal (unión de la capa PRC).
//
// Uso:
//   node scripts/datos/grilla-providencia.ts            zonas PRC
//   node scripts/datos/grilla-providencia.ts --hex 250  hexágonos de 250 m
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";

const DATA = join(import.meta.dirname, "..", "..", "data");
const ENTRADA = join(DATA, "normativa", "providencia", "zonas.json");
const SALIDA = join(DATA, "zonas", "providencia.json");

/** Zonas PRC que no admiten locales: no son zonas de análisis. */
export const NO_EDIFICABLES = new Set(["Espacio Público", "PqC", "PqI", "PqI(p)", "PqM", "Pqac", "PzC", "PzV", "Pzt", "AVC"]);

/** Polígonos PRC más chicos que esto (m²) se descartan: astillas de digitalización, no manzanas. */
export const AREA_MINIMA_PRC_M2 = 500;

/** Un hexágono recortado que conserva menos de esta fracción de su área se descarta (astillas del borde). */
export const AREA_MINIMA_HEX = 0.3;

type Prop = { zona: string; nombre: string };
type FeaturePrc = Feature<Polygon | MultiPolygon, Prop>;

export interface ZonaGenerada {
  id: string;
  nombre: string;
  geometria: Polygon | MultiPolygon;
  centroide: [number, number];
  zonaPRC?: string;
}

function centroideDentro(f: Feature<Polygon | MultiPolygon>): [number, number] {
  let c = turf.centroid(f);
  if (!turf.booleanPointInPolygon(c, f)) c = turf.pointOnFeature(f);
  const [lng, lat] = c.geometry.coordinates;
  return [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
}

const slug = (s: string) => s.replace(/[^A-Za-z0-9]+/g, "").toLowerCase();

export function zonasDesdePrc(features: FeaturePrc[]): ZonaGenerada[] {
  const porZona = new Map<string, number>();
  const zonas: ZonaGenerada[] = [];
  for (const f of features) {
    const codigo = f.properties.zona;
    if (NO_EDIFICABLES.has(codigo) || turf.area(f) < AREA_MINIMA_PRC_M2) continue;
    const n = (porZona.get(codigo) ?? 0) + 1;
    porZona.set(codigo, n);
    const geo = turf.truncate(f, { precision: 6 });
    zonas.push({
      id: `prc-${slug(codigo)}-${String(n).padStart(3, "0")}`,
      nombre: `${codigo} n.º ${n}`,
      geometria: geo.geometry,
      centroide: centroideDentro(geo),
      zonaPRC: codigo,
    });
  }
  return zonas;
}

export function grillaRecortada(features: FeaturePrc[], ladoM: number): ZonaGenerada[] {
  const limite = turf.union(turf.featureCollection(features));
  if (!limite) throw new Error("No se pudo unir la capa del PRC");
  const grilla = turf.hexGrid(turf.bbox(limite), ladoM / 1000, { units: "kilometers" });
  const zonas: ZonaGenerada[] = [];
  for (const hex of grilla.features) {
    const recorte = turf.intersect(turf.featureCollection([hex, limite]));
    if (!recorte || turf.area(recorte) < AREA_MINIMA_HEX * turf.area(hex)) continue;
    const geo = turf.truncate(recorte, { precision: 6 });
    zonas.push({
      id: `hex-${String(zonas.length + 1).padStart(3, "0")}`,
      nombre: `Hexágono ${zonas.length + 1}`,
      geometria: geo.geometry,
      centroide: centroideDentro(geo),
    });
  }
  return zonas;
}

async function main() {
  const i = process.argv.indexOf("--hex");
  const lado = i > 0 ? Number(process.argv[i + 1]) : undefined;
  const capa = JSON.parse(await readFile(ENTRADA, "utf8")) as { features: FeaturePrc[] };
  const hoy = new Date().toISOString().slice(0, 10);
  const [zonas, detalle] = lado
    ? [
        grillaRecortada(capa.features, lado),
        `Hexágonos de ${lado} m de lado recortados al límite comunal (unión de la capa PRC Providencia del MINVU).`,
      ]
    : [
        zonasDesdePrc(capa.features),
        `Polígonos edificables de la capa PRC Providencia del MINVU (sin parques, plazas, espacio público ni AVC; sin polígonos de menos de ${AREA_MINIMA_PRC_M2} m²).`,
      ];
  await mkdir(join(SALIDA, ".."), { recursive: true });
  await writeFile(
    SALIDA,
    JSON.stringify({
      fuente: { nombre: "Zonas de análisis UBI, Providencia", detalle, fecha: hoy },
      modo: lado ? "hexagonos" : "prc",
      zonas,
    }) + "\n",
  );
  console.log(`${zonas.length} zonas (${lado ? `hexágonos de ${lado} m` : "PRC"}) → ${SALIDA}`);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await main();
