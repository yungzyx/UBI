// Zonas de análisis de una comuna que no es Providencia: cada manzana del Censo 2024
// (data/demanda/<comuna>-manzanas.json) se parte según las zonas del PRC que la cruzan
// (data/normativa/<comuna>/prc-zonas.geojson) y se nombra con las calles de OSM más cercanas.
// Es el mismo criterio de scripts/datos/construir.ts, que arma data/zonas.geojson de Providencia.
// Uso: node scripts/datos/zonas-comuna.ts --comuna nunoa [--refrescar]
// Salida: data/zonas-<comuna>.geojson. Las calles de OSM quedan en scripts/datos/.cache-zonas/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as turf from "@turf/turf";
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import { cajaComuna, comunaDeArgs } from "./comunas.ts";

type Poligono = Polygon | MultiPolygon;

const COMUNA = comunaDeArgs();
const RAIZ = join(import.meta.dirname, "..", "..");
const MANZANAS = join(RAIZ, "data", "demanda", `${COMUNA.slug}-manzanas.json`);
const PRC = join(RAIZ, "data", "normativa", COMUNA.slug, "prc-zonas.geojson");
const CACHE = join(import.meta.dirname, ".cache-zonas", `calles-${COMUNA.slug}.json`);
const SALIDA = join(RAIZ, "data", `zonas-${COMUNA.slug}.geojson`);
/** Servidores de Overpass, en orden: si uno está saturado se prueba el siguiente. */
const OVERPASS = process.env.OVERPASS_URL ? [process.env.OVERPASS_URL] : ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];

/** Trozos de manzana menores que esto (desfases entre capas) se descartan, como en construir.ts. */
const MIN_TROZO_M2 = 400;
const MIN_TROZO_FRACCION = 0.1;

const redondear = (p: Position): Position => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6];
function redondearGeom(g: Poligono): Poligono {
  if (g.type === "Polygon") return { type: "Polygon", coordinates: g.coordinates.map((r) => r.map(redondear)) };
  return { type: "MultiPolygon", coordinates: g.coordinates.map((p) => p.map((r) => r.map(redondear))) };
}
const bboxSeTocan = (a: number[], b: number[]) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

type Calles = { elements: { type: string; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[] };

async function calles(): Promise<Calles> {
  // SIN_CALLES=1: sin consultar Overpass (caído o bloqueado): las zonas quedan sin nombre de calle.
  if (process.env.SIN_CALLES) return { elements: [] };
  if (!process.argv.includes("--refrescar") && existsSync(CACHE)) return JSON.parse(await readFile(CACHE, "utf8"));
  const [o, s, e, n] = cajaComuna(COMUNA, 300);
  const consulta = `[out:json][timeout:120];way["highway"]["name"](${s},${o},${n},${e});out geom tags;`;
  let json: Calles | undefined;
  for (let intento = 0; intento < 6 && !json; intento++) {
    const res = await fetch(OVERPASS[intento % OVERPASS.length], {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "UBI datos (hackathon)" },
      body: new URLSearchParams({ data: consulta }),
    });
    if (res.ok) json = (await res.json()) as Calles;
    else {
      console.warn(`Overpass respondió ${res.status}; reintento`);
      await new Promise((ok) => setTimeout(ok, 5000 * (intento + 1)));
    }
  }
  if (!json) throw new Error("Overpass no respondió después de 6 intentos");
  await mkdir(join(CACHE, ".."), { recursive: true });
  await writeFile(CACHE, JSON.stringify(json));
  return json;
}

async function main() {
  if (COMUNA.slug === "providencia") throw new Error("Providencia se arma con scripts/datos/construir.ts (data/zonas.geojson)");
  const censo = JSON.parse(await readFile(MANZANAS, "utf8")) as FeatureCollection<Poligono> & {
    features: (Feature<Poligono> & { id: string })[];
  };
  const prcFc = JSON.parse(await readFile(PRC, "utf8")) as FeatureCollection<
    Poligono,
    { zonaMinvu: string; zonaPRC?: string }
  > & { metadata?: { fuente?: unknown } };
  const prc = prcFc.features;
  const prcBbox = prc.map((f) => turf.bbox(f));

  const tramos = (await calles()).elements
    .filter((e) => e.type === "way" && e.tags?.name && e.geometry && e.geometry.length > 1)
    .map((e) => turf.lineString(e.geometry!.map((g) => [g.lon, g.lat]), { nombre: e.tags!.name }));
  const tramosBbox = tramos.map((t) => turf.bbox(t));

  function nombrar(centro: Position): string | undefined {
    const cerca = new Map<string, number>();
    const d0 = 250 / 100_000;
    tramos.forEach((t, i) => {
      const b = tramosBbox[i];
      if (centro[0] < b[0] - d0 || centro[0] > b[2] + d0 || centro[1] < b[1] - d0 || centro[1] > b[3] + d0) return;
      const d = turf.pointToLineDistance(centro, t, { units: "meters" });
      if (d > 250) return;
      const nombre = t.properties!.nombre as string;
      const previo = cerca.get(nombre);
      if (previo === undefined || d < previo) cerca.set(nombre, d);
    });
    const orden = [...cerca.entries()].sort((a, b) => a[1] - b[1]).map(([n]) => n);
    if (orden.length === 0) return undefined;
    return orden.length === 1 ? orden[0] : `${orden[0]} con ${orden[1]}`;
  }

  const zonas: Feature<Poligono>[] = [];
  const manzanas = [...censo.features].filter((f) => f.geometry).sort((a, b) => Number(a.id) - Number(b.id));
  for (const mz of manzanas) {
    const manzana = String(mz.id);
    const f = turf.feature(redondearGeom(turf.simplify(turf.feature(mz.geometry), { tolerance: 0.000005, highQuality: true }).geometry));
    const area = turf.area(f);
    const bb = turf.bbox(f);
    const porZona = new Map<string, { zonaMinvu: string; zonaPRC?: string; geom: Feature<Poligono> }>();
    for (let i = 0; i < prc.length; i++) {
      if (!bboxSeTocan(bb, prcBbox[i])) continue;
      let inter: Feature<Poligono> | null = null;
      try {
        inter = turf.intersect(turf.featureCollection([f, prc[i]])) as Feature<Poligono> | null;
      } catch {
        continue; // geometría inválida en la capa: se ignora ese polígono
      }
      if (!inter) continue;
      const clave = prc[i].properties.zonaMinvu;
      const previo = porZona.get(clave);
      const unido = previo ? (turf.union(turf.featureCollection([previo.geom, inter])) as Feature<Poligono> | null) : inter;
      porZona.set(clave, { zonaMinvu: clave, zonaPRC: prc[i].properties.zonaPRC, geom: unido ?? inter });
    }
    const trozos = [...porZona.values()]
      .map((t) => ({ ...t, area: turf.area(t.geom) }))
      .filter((t) => t.area >= MIN_TROZO_M2 && t.area / area >= MIN_TROZO_FRACCION)
      .sort((a, b) => b.area - a.area);
    const piezas = trozos.length ? trozos : [{ zonaMinvu: undefined, zonaPRC: undefined, geom: f as Feature<Poligono>, area }];
    const areaTotal = piezas.reduce((s, t) => s + t.area, 0);
    piezas.forEach((t, k) => {
      const id = piezas.length === 1 ? `mz-${manzana}` : `mz-${manzana}-${k + 1}`;
      const nombre = nombrar(turf.pointOnFeature(t.geom).geometry.coordinates);
      zonas.push(
        turf.feature(redondearGeom(t.geom.geometry), {
          id,
          ...(nombre ? { nombre } : {}),
          centroide: redondear(turf.centroid(t.geom).geometry.coordinates) as [number, number],
          ...(t.zonaPRC ? { zonaPRC: t.zonaPRC } : {}),
          ...(t.zonaMinvu ? { zonaMinvu: t.zonaMinvu } : {}),
          manzana,
          fraccionManzana: Math.round((t.area / areaTotal) * 1000) / 1000,
        }),
      );
    });
  }

  const fecha = new Date().toISOString().slice(0, 10);
  await writeFile(
    SALIDA,
    JSON.stringify({
      type: "FeatureCollection",
      metadata: {
        comuna: COMUNA.nombre,
        unidad: "Manzana censal Censo 2024 (INE) partida por zona de uso de suelo del PRC",
        zonaPRC: `Zona del PRC de ${COMUNA.nombre} del trozo de manzana (intersección con la capa del MINVU). Sin zonaPRC: zona patrimonial, área verde u otra sin tabla de usos; el filtro la trata como ambigua.`,
        fuentes: [
          { nombre: "Censo 2024 INE", detalle: "Base manzana-entidad vía geoportal IDE MINVU (INE_CPV2024, capa 8)", url: "https://geoide.minvu.cl/server2/rest/services/INE_CPV2024/MapServer/8", fecha },
          prcFc.metadata?.fuente,
          { nombre: "OpenStreetMap", detalle: "Nombres de calles (Overpass)", url: "https://www.openstreetmap.org", fecha },
        ].filter(Boolean),
      },
      features: zonas,
    }) + "\n",
  );
  const conPRC = zonas.filter((z) => z.properties?.zonaPRC).length;
  console.log(`${zonas.length} zonas de ${manzanas.length} manzanas, ${conPRC} con zonaPRC → ${SALIDA}`);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await main();
