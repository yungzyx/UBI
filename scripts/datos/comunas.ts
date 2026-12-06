// Comunas que UBI sabe procesar. Cada script de datos recibe `--comuna <slug>` (Providencia si no viene)
// y escribe data/<carpeta>/<slug>-*.json. Agregar una comuna es agregar una fila aquí.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as turf from "@turf/turf";

export interface Comuna {
  slug: string;
  nombre: string;
  /** Código Único Territorial del INE. */
  cut: number;
  /** Código de comuna del SII (no es el del INE); null si aún no se conoce. */
  sii: number | null;
}

export const COMUNAS: Record<string, Comuna> = {
  providencia: { slug: "providencia", nombre: "Providencia", cut: 13123, sii: 15103 },
  nunoa: { slug: "nunoa", nombre: "Ñuñoa", cut: 13120, sii: 15105 },
  "las-condes": { slug: "las-condes", nombre: "Las Condes", cut: 13114, sii: 15108 },
  "la-florida": { slug: "la-florida", nombre: "La Florida", cut: 13110, sii: 15128 },
};

/** Comuna pedida con `--comuna <slug>`; Providencia por defecto. */
export function comunaDeArgs(argv: string[] = process.argv): Comuna {
  const i = argv.indexOf("--comuna");
  const slug = i >= 0 ? argv[i + 1] : "providencia";
  const c = COMUNAS[slug];
  if (!c) throw new Error(`Comuna desconocida: ${slug}. Conocidas: ${Object.keys(COMUNAS).join(", ")}`);
  return c;
}

/**
 * Caja [oeste, sur, este, norte] de la comuna según sus manzanas del Censo (data/demanda/<slug>-manzanas.json,
 * generado por censo-providencia.ts), agrandada en `margenM` metros.
 */
export function cajaComuna(c: Comuna, margenM = 0): [number, number, number, number] {
  const ruta = join(import.meta.dirname, "..", "..", "data", "demanda", `${c.slug}-manzanas.json`);
  const fc = JSON.parse(readFileSync(ruta, "utf8"));
  const [o, s, e, n] = turf.bbox(fc);
  const dLat = margenM / 110_574;
  const dLng = margenM / (111_320 * Math.cos((((s + n) / 2) * Math.PI) / 180));
  return [o - dLng, s - dLat, e + dLng, n + dLat].map((x) => Number(x.toFixed(5))) as [number, number, number, number];
}
