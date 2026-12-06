// Construye data/zonas.geojson, data/prc-zonas.geojson y data/demanda-ine.json
// a partir de las fuentes crudas que deja descargar.ts en .cache.
// Uso: node scripts/datos/descargar.ts && node scripts/datos/construir.ts
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as turf from "@turf/turf";
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";

const CACHE = join(import.meta.dirname, ".cache");
const DATA = join(import.meta.dirname, "..", "..", "data");
const FECHA_DESCARGA = "2026-12-05";

type Poligono = Polygon | MultiPolygon;
type EsriFeature = { attributes: Record<string, unknown>; geometry: { rings: Position[][] } };

// Prefijo de uso de la capa MINVU -> sigla de la ordenanza (cuadro 28, art. 6.2.02).
const USOS_ORDENANZA: Record<string, string> = {
  UR: "UR",
  "UpR y Er": "UpR y Er",
  "UpR y E": "UpR y E",
  "UpR y ECr": "UpR y ECr",
  UpEC: "UpEC",
  "UpAp e Ir": "UpAP e Ir",
};
// Edificación "IP": predios en áreas de protección patrimonial, regidas por las ZUSP (art. 6.2.03),
// que la capa MINVU no distingue. Se dejan sin zonaPRC: el filtro las trata como "ambiguo" (DOM).
const EDIFICACION_PATRIMONIAL = "IP";

const redondear = (p: Position): Position => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6];

function anilloAbierto(r: Position[]) {
  return r.map(redondear);
}

// Esri: anillos exteriores en sentido horario, huecos en antihorario.
function esriAGeojson(rings: Position[][]): Poligono {
  const exteriores: Position[][][] = [];
  const huecos: Position[][] = [];
  for (const ring of rings) {
    const r = anilloAbierto(ring);
    if (turf.booleanClockwise(r)) exteriores.push([r.slice().reverse()]);
    else huecos.push(r.slice().reverse());
  }
  for (const h of huecos) {
    const destino = exteriores.find((ext) => turf.booleanPointInPolygon(h[0], turf.polygon([ext[0]]))) ?? exteriores[0];
    destino.push(h);
  }
  return exteriores.length === 1
    ? { type: "Polygon", coordinates: exteriores[0] }
    : { type: "MultiPolygon", coordinates: exteriores };
}

function redondearGeom(g: Poligono): Poligono {
  if (g.type === "Polygon") return { type: "Polygon", coordinates: g.coordinates.map((r) => r.map(redondear)) };
  return { type: "MultiPolygon", coordinates: g.coordinates.map((p) => p.map((r) => r.map(redondear))) };
}

const prcCrudo = JSON.parse(await readFile(join(CACHE, "prc-providencia-minvu.json"), "utf8")) as { features: EsriFeature[] };
const censo = JSON.parse(await readFile(join(CACHE, "censo2024-manzanas-providencia.geojson"), "utf8")) as FeatureCollection<
  Poligono,
  Record<string, number | string | null>
>;
const calles = JSON.parse(await readFile(join(CACHE, "osm-calles-providencia.json"), "utf8")) as {
  elements: { type: string; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[];
};

// 1. Zonas del PRC
type PropsPRC = { zonaMinvu: string; uso: string; edificacion: string; zonaPRC?: string; nombre: string };
const prc: Feature<Poligono, PropsPRC>[] = prcCrudo.features.map((f) => {
  const zonaMinvu = String(f.attributes.ZONA).trim();
  const [uso, edificacion = ""] = zonaMinvu.split("/").map((s) => s.trim());
  const sigla = USOS_ORDENANZA[uso];
  const patrimonial = edificacion.split(" ")[0] === EDIFICACION_PATRIMONIAL;
  return turf.feature(esriAGeojson(f.geometry.rings), {
    zonaMinvu,
    uso,
    edificacion,
    ...(sigla && !patrimonial ? { zonaPRC: sigla } : {}),
    nombre: String(f.attributes.NOMBRE ?? zonaMinvu).trim(),
  });
});
const prcBbox = prc.map((f) => turf.bbox(f));

// 2. Calles con nombre (OSM) para nombrar cada manzana
const tramos = calles.elements
  .filter((e) => e.type === "way" && e.tags?.name && e.geometry && e.geometry.length > 1)
  .map((e) => turf.lineString(e.geometry!.map((g) => [g.lon, g.lat]), { nombre: e.tags!.name }));

function nombrarManzana(centro: Position): string | undefined {
  const cerca = new Map<string, number>();
  for (const t of tramos) {
    const d = turf.pointToLineDistance(centro, t, { units: "meters" });
    if (d > 250) continue;
    const nombre = t.properties!.nombre as string;
    const previo = cerca.get(nombre);
    if (previo === undefined || d < previo) cerca.set(nombre, d);
  }
  const orden = [...cerca.entries()].sort((a, b) => a[1] - b[1]).map(([n]) => n);
  if (orden.length === 0) return undefined;
  return orden.length === 1 ? orden[0] : `${orden[0]} con ${orden[1]}`;
}

function bboxSeTocan(a: number[], b: number[]) {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

// 3. Manzanas censales -> zonas de análisis
type PropsZona = {
  id: string;
  nombre?: string;
  centroide: [number, number];
  zonaPRC?: string;
  zonaMinvu?: string;
  manzana: string;
  fraccionManzana: number;
};
const zonas: Feature<Poligono, PropsZona>[] = [];
const demanda: { zona: string; valores: Record<string, number> }[] = [];

const VARIABLES = [
  { codigo: "personas_total", nombre: "Personas residentes", unidad: "personas", columna: "n_per" },
  { codigo: "personas_0_5", nombre: "Personas de 0 a 5 años", unidad: "personas", columna: "n_edad_0_5" },
  { codigo: "personas_6_13", nombre: "Personas de 6 a 13 años", unidad: "personas", columna: "n_edad_6_13" },
  { codigo: "personas_14_17", nombre: "Personas de 14 a 17 años", unidad: "personas", columna: "n_edad_14_17" },
  { codigo: "personas_18_24", nombre: "Personas de 18 a 24 años", unidad: "personas", columna: "n_edad_18_24" },
  { codigo: "personas_25_44", nombre: "Personas de 25 a 44 años", unidad: "personas", columna: "n_edad_25_44" },
  { codigo: "personas_45_59", nombre: "Personas de 45 a 59 años", unidad: "personas", columna: "n_edad_45_59" },
  { codigo: "personas_60_mas", nombre: "Personas de 60 años o más", unidad: "personas", columna: "n_edad_60_mas" },
  { codigo: "hogares_total", nombre: "Hogares", unidad: "hogares", columna: "n_hog" },
  { codigo: "hogares_con_menores", nombre: "Hogares con menores de edad", unidad: "hogares", columna: "n_hog_menores" },
] as const;

const manzanas = censo.features
  .filter((f) => f.geometry && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon"))
  .sort((a, b) => Number(a.properties.manzent) - Number(b.properties.manzent));

// Cada manzana se parte según las zonas del PRC que la cruzan: los frentes comerciales y los interiores
// residenciales de una misma manzana suelen tener usos distintos. Los trozos menores que
// MIN_TROZO_M2 y MIN_TROZO_FRACCION (desfases entre capas) se descartan y su población pasa a los trozos que quedan.
const MIN_TROZO_M2 = 400;
const MIN_TROZO_FRACCION = 0.1;

for (const mz of manzanas) {
  const manzana = String(mz.properties.manzent);
  const geom = redondearGeom(turf.simplify(turf.feature(mz.geometry), { tolerance: 0.000005, highQuality: true }).geometry);
  const f = turf.feature(geom);
  const area = turf.area(f);
  const bb = turf.bbox(f);
  const porZona = new Map<string, { prop: PropsPRC; geom: Feature<Poligono> }>();
  for (let i = 0; i < prc.length; i++) {
    if (!bboxSeTocan(bb, prcBbox[i])) continue;
    const inter = turf.intersect(turf.featureCollection([f, prc[i]]));
    if (!inter) continue;
    const clave = prc[i].properties.zonaMinvu;
    const previo = porZona.get(clave);
    const unido = previo ? turf.union(turf.featureCollection([previo.geom, inter])) : inter;
    porZona.set(clave, { prop: prc[i].properties, geom: unido ?? inter });
  }
  const trozos = [...porZona.values()]
    .map((t) => ({ ...t, area: turf.area(t.geom) }))
    .filter((t) => t.area >= MIN_TROZO_M2 && t.area / area >= MIN_TROZO_FRACCION)
    .sort((a, b) => b.area - a.area);
  const enteras = trozos.length === 0;
  const piezas = enteras
    ? [{ prop: undefined as PropsPRC | undefined, geom: f as Feature<Poligono>, area }]
    : trozos;
  const areaTotal = piezas.reduce((s, t) => s + t.area, 0);
  piezas.forEach((t, k) => {
    const id = piezas.length === 1 ? `mz-${manzana}` : `mz-${manzana}-${k + 1}`;
    const g = redondearGeom(t.geom.geometry);
    const fraccion = t.area / areaTotal;
    const centro = turf.pointOnFeature(t.geom).geometry.coordinates;
    const centroide = redondear(turf.centroid(t.geom).geometry.coordinates) as [number, number];
    const nombre = nombrarManzana(centro);
    zonas.push(
      turf.feature(g, {
        id,
        ...(nombre ? { nombre } : {}),
        centroide,
        ...(t.prop?.zonaPRC ? { zonaPRC: t.prop.zonaPRC } : {}),
        ...(t.prop ? { zonaMinvu: t.prop.zonaMinvu } : {}),
        manzana,
        fraccionManzana: Math.round(fraccion * 1000) / 1000,
      }),
    );
    const valores: Record<string, number> = {};
    for (const v of VARIABLES) {
      const crudo = mz.properties[v.columna];
      if (crudo === null || crudo === undefined || crudo === "") continue;
      const x = Number(crudo);
      if (Number.isFinite(x) && x >= 0) valores[v.codigo] = Math.round(x * fraccion * 10) / 10;
    }
    demanda.push({ zona: id, valores });
  });
}

const json = (x: unknown) => JSON.stringify(x) + "\n";

await writeFile(
  join(DATA, "zonas.geojson"),
  json({
    type: "FeatureCollection",
    metadata: {
      comuna: "Providencia",
      unidad: "Manzana censal Censo 2024 (INE) partida por zona de uso de suelo del PRC",
      zonaPRC:
        "Uso de suelo del PRC del trozo de manzana (intersección con la capa MINVU 2019). Sin zonaPRC: área patrimonial (edificación IP, regida por las ZUSP del art. 6.2.03), código de la capa que no existe en la ordenanza vigente (ej. UpR), área verde o espacio público; el filtro la trata como ambigua.",
      fuentes: [
        {
          nombre: "Censo 2024 INE (réplica SENAPRED ArcGIS)",
          detalle: "Cartografía manzana-entidad del INE, servicio https://visor-grd.senapred.gob.cl/arcgis/rest/services/SIIE/censo2024/MapServer/4",
          url: "https://visor-grd.senapred.gob.cl/arcgis/rest/services/SIIE/censo2024/MapServer/4",
          fecha: FECHA_DESCARGA,
        },
        { nombre: "PRC Providencia, capa MINVU", detalle: "Interpretación del PRC, MINVU 2019", url: "https://ideserver.sma.gob.cl/arcgis/rest/services/IDE/MINVU/MapServer/425", fecha: FECHA_DESCARGA },
        { nombre: "OpenStreetMap", detalle: "Nombres de calles (Overpass)", url: "https://www.openstreetmap.org", fecha: FECHA_DESCARGA },
      ],
    },
    features: zonas,
  }),
);

await writeFile(
  join(DATA, "prc-zonas.geojson"),
  json({
    type: "FeatureCollection",
    metadata: {
      comuna: "Providencia",
      fuente: { nombre: "PRC Providencia, capa MINVU", detalle: "Interpretación del PRC, MINVU 2019", url: "https://ideserver.sma.gob.cl/arcgis/rest/services/IDE/MINVU/MapServer/425", fecha: FECHA_DESCARGA },
    },
    features: prc,
  }),
);

await writeFile(
  join(DATA, "demanda-ine.json"),
  JSON.stringify(
    {
      version: 1,
      comuna: "Providencia",
      datoDeEjemplo: false,
      fuente: {
        nombre: "Censo 2024 INE (réplica SENAPRED ArcGIS)",
        detalle:
          "Base manzana-entidad del INE (publicada el 16-12-2025), leída del servicio https://visor-grd.senapred.gob.cl/arcgis/rest/services/SIIE/censo2024/MapServer/4. Cada manzana se reparte entre sus trozos de zona PRC en proporción a la superficie",
        url: "https://visor-grd.senapred.gob.cl/arcgis/rest/services/SIIE/censo2024/MapServer/4",
        fecha: FECHA_DESCARGA,
      },
      variables: VARIABLES.map(({ codigo, nombre, unidad, columna }) => ({ codigo, nombre, unidad, detalle: `Columna ${columna}` })),
      zonas: demanda,
    },
    null,
    1,
  ) + "\n",
);

const conPRC = zonas.filter((z) => z.properties.zonaPRC).length;
const porZona: Record<string, number> = {};
for (const z of zonas) porZona[z.properties.zonaPRC ?? "(sin zonaPRC)"] = (porZona[z.properties.zonaPRC ?? "(sin zonaPRC)"] ?? 0) + 1;
console.log(`zonas: ${zonas.length}, con zonaPRC: ${conPRC}`, porZona);
