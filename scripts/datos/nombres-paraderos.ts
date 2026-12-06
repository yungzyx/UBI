// Nombra las zonas que quedaron sin nombre de calle (zonas-comuna.ts con SIN_CALLES=1, Overpass caído)
// con el paradero o la estación más cercana del GTFS del DTPM, que trae la esquina:
// «PA482-Copiapó / esq. Lira» → «Cerca de Copiapó con Lira». No toca las zonas que ya tienen nombre.
// Uso: node scripts/datos/nombres-paraderos.ts   (todas las comunas con zonas sin nombre)
// Entrada: data/accesibilidad/<comuna>-transporte.json. Salida: data/zonas-<comuna>.geojson.
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { COMUNAS } from "./comunas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
/** Hasta aquí se dice «Cerca de»; más lejos, la distancia redondeada («A 450 m de…»). */
const CERCA_M = 300;

interface Parada { nombre: string; modo: string; coordenadas: [number, number] }
interface Fuente { nombre: string; detalle?: string; url?: string; fecha: string }

/** Lugar que nombra una parada del GTFS, sin su código ni el número de parada. */
export function lugarDeParada(parada: Pick<Parada, "nombre" | "modo">): string {
  if (parada.modo === "metro") return `Metro ${parada.nombre}`;
  const nombre = parada.nombre
    .replace(/^[A-Z]+\d+\s*-\s*/, "")
    .replace(/\s*\(And[eé]n\s*\d+\)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const esquina = nombre.match(/^(.+?) \/ esq\. (.+)$/);
  if (esquina) return `${esquina[1]} con ${esquina[2]}`;
  const parada2 = nombre.match(/^Parada[^/]*\/ (.+)$/);
  if (parada2) return parada2[1].replace(/^\(M\) /, "Metro ");
  return nombre;
}

/** Nombre de una zona según la parada más cercana a su centroide; undefined si no hay paradas. */
export function nombrePorParada(centroide: [number, number], paradas: Parada[]): string | undefined {
  const mPorGradoLng = 111_320 * Math.cos((centroide[1] * Math.PI) / 180);
  let mejor: Parada | undefined;
  let distancia = Infinity;
  for (const parada of paradas) {
    const d = Math.hypot((parada.coordenadas[0] - centroide[0]) * mPorGradoLng, (parada.coordenadas[1] - centroide[1]) * 110_574);
    if (d < distancia) [mejor, distancia] = [parada, d];
  }
  if (!mejor) return undefined;
  const lugar = lugarDeParada(mejor);
  return distancia <= CERCA_M ? `Cerca de ${lugar}` : `A ${Math.round(distancia / 50) * 50} m de ${lugar}`;
}

async function main() {
  for (const { slug } of Object.values(COMUNAS)) {
    const rutaZonas = join(RAIZ, "data", `zonas-${slug}.geojson`);
    const rutaParadas = join(RAIZ, "data", "accesibilidad", `${slug}-transporte.json`);
    if (!existsSync(rutaZonas) || !existsSync(rutaParadas)) continue;
    const fc = JSON.parse(await readFile(rutaZonas, "utf8")) as {
      metadata?: { fuentes?: Fuente[] };
      features: { properties: { id: string; nombre?: string; centroide: [number, number] } }[];
    };
    const sinNombre = fc.features.filter((f) => !f.properties.nombre);
    if (sinNombre.length === 0) continue;
    const { paradas, fuente } = JSON.parse(await readFile(rutaParadas, "utf8")) as { paradas: Parada[]; fuente: Fuente };
    for (const f of sinNombre) {
      const nombre = nombrePorParada(f.properties.centroide, paradas);
      if (!nombre) continue;
      // `nombre` va después de `id`, como en las zonas nombradas con calles de OSM.
      const { id, ...resto } = f.properties;
      f.properties = { id, nombre, ...resto };
    }
    // Si las calles de OSM no nombraron ninguna zona, esa fuente no se usó: la reemplaza el GTFS.
    if (fc.metadata?.fuentes) {
      const fuentes = fc.metadata.fuentes.filter((x) => sinNombre.length < fc.features.length || x.nombre !== "OpenStreetMap");
      fuentes.push({ nombre: fuente.nombre, detalle: "Nombre de las zonas sin calle de OSM: paradero o estación más cercana al centroide", url: fuente.url, fecha: fuente.fecha });
      fc.metadata.fuentes = fuentes;
    }
    await writeFile(rutaZonas, `${JSON.stringify(fc)}\n`);
    console.log(`${slug}: ${sinNombre.length} zonas nombradas con el GTFS`);
  }
}

if (import.meta.main) await main();
