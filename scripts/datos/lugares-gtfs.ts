// Gazetteer mínimo de las comunas nuevas, sin Overpass: sus estaciones de Metro, tomadas del GTFS ya descargado
// (data/accesibilidad/<comuna>-transporte.json). Cada estación se asigna a la comuna más cercana (por sus
// manzanas del Censo) y se omite si ya está en el gazetteer de una comuna con integración manual.
// Barrios, parques e hitos vienen de data/demo-cache/generar-lugares.ts cuando Overpass está disponible.
// Uso: node scripts/datos/lugares-gtfs.ts
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as turf from "@turf/turf";
import type { Feature, Polygon } from "geojson";
import { COMUNAS } from "./comunas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const MANUALES = ["providencia", "nunoa", "las-condes", "la-florida"];
const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/ñ/g, "n").trim();
const leer = (ruta: string) => JSON.parse(readFileSync(join(RAIZ, ruta), "utf8"));

const yaEstan = new Set<string>();
for (const slug of MANUALES) for (const l of leer(`data/demo-cache/lugares-${slug}.json`).lugares) if (l.tipo === "metro") yaEstan.add(norm(l.nombre));

const nuevas = Object.values(COMUNAS).filter((c) => !MANUALES.includes(c.slug) && existsSync(join(RAIZ, `data/accesibilidad/${c.slug}-transporte.json`)) && existsSync(join(RAIZ, `data/demanda/${c.slug}-manzanas.json`)));
const centros = nuevas.map((c) => ({
  c,
  pts: (leer(`data/demanda/${c.slug}-manzanas.json`).features as Feature<Polygon>[]).map((f) => {
    const [o, s, e, n] = turf.bbox(f);
    return [(o + e) / 2, (s + n) / 2] as [number, number];
  }),
}));

const fuente = { nombre: "DTPM, GTFS vigente (estaciones de Metro)", detalle: "Estaciones de Metro del GTFS de data/accesibilidad", url: "https://dtpm.cl/index.php/gtfs-vigente", fecha: new Date().toISOString().slice(0, 10) };
const porComuna = new Map<string, unknown[]>(nuevas.map((c) => [c.slug, []]));
const vistas = new Set<string>();
for (const c of nuevas) {
  const t = leer(`data/accesibilidad/${c.slug}-transporte.json`);
  for (const p of t.paradas as { id: string; nombre: string; modo: string; coordenadas: [number, number] }[]) {
    if (p.modo !== "metro") continue;
    const nombre = `Metro ${p.nombre}`;
    const clave = norm(nombre);
    if (yaEstan.has(clave) || vistas.has(clave)) continue;
    // Comuna más cercana según el centro de sus manzanas.
    let mejor: { slug: string; d: number } | undefined;
    for (const { c: cc, pts } of centros) {
      for (const q of pts) {
        const d = (q[0] - p.coordenadas[0]) ** 2 + (q[1] - p.coordenadas[1]) ** 2;
        if (!mejor || d < mejor.d) mejor = { slug: cc.slug, d };
      }
    }
    if (!mejor || Math.sqrt(mejor.d) > 0.004) continue; // a más de ~400 m de toda manzana: no es de estas comunas
    vistas.add(clave);
    const n = norm(p.nombre);
    (porComuna.get(mejor.slug) as unknown[]).push({
      id: `gtfs/${p.id}`,
      nombre,
      tipo: "metro",
      lat: Math.round(p.coordenadas[1] * 1e6) / 1e6,
      lng: Math.round(p.coordenadas[0] * 1e6) / 1e6,
      alias: [...new Set([`metro ${n}`, `estacion ${n}`, `estacion de metro ${n}`, `estacion del metro ${n}`])],
      comuna: mejor.slug,
      fuente,
    });
  }
}
for (const c of nuevas) {
  const lugares = porComuna.get(c.slug)!;
  writeFileSync(join(RAIZ, `data/demo-cache/lugares-${c.slug}.json`), JSON.stringify({ comuna: c.nombre, consultaOverpass: "", lugares }, null, 2) + "\n");
}
console.log(`${nuevas.length} comunas, ${[...porComuna.values()].reduce((a, l) => a + l.length, 0)} estaciones de Metro`);
