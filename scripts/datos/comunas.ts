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
  /**
   * Código de comuna del SII (no es el del INE); null si aún no se conoce. Una lista cuando el SII reparte
   * la comuna en varios códigos (Santiago: 13101, 13134 y 13135): se prueba cada uno hasta que uno responde.
   */
  sii: number | number[] | null;
}

export const COMUNAS: Record<string, Comuna> = {
  providencia: { slug: "providencia", nombre: "Providencia", cut: 13123, sii: 15103 },
  nunoa: { slug: "nunoa", nombre: "Ñuñoa", cut: 13120, sii: 15105 },
  "las-condes": { slug: "las-condes", nombre: "Las Condes", cut: 13114, sii: 15108 },
  "la-florida": { slug: "la-florida", nombre: "La Florida", cut: 13110, sii: 15128 },
  santiago: { slug: "santiago", nombre: "Santiago", cut: 13101, sii: [13101, 13134, 13135] },
  maipu: { slug: "maipu", nombre: "Maipú", cut: 13119, sii: 14109 },
  "san-bernardo": { slug: "san-bernardo", nombre: "San Bernardo", cut: 13401, sii: 16401 },
  cerrillos: { slug: "cerrillos", nombre: "Cerrillos", cut: 13102, sii: 14166 },
  "cerro-navia": { slug: "cerro-navia", nombre: "Cerro Navia", cut: 13103, sii: 14156 },
  conchali: { slug: "conchali", nombre: "Conchalí", cut: 13104, sii: 14127 },
  "el-bosque": { slug: "el-bosque", nombre: "El Bosque", cut: 13105, sii: 16165 },
  "estacion-central": { slug: "estacion-central", nombre: "Estación Central", cut: 13106, sii: 14157 },
  huechuraba: { slug: "huechuraba", nombre: "Huechuraba", cut: 13107, sii: 14158 },
  independencia: { slug: "independencia", nombre: "Independencia", cut: 13108, sii: 13167 },
  "la-cisterna": { slug: "la-cisterna", nombre: "La Cisterna", cut: 13109, sii: 16110 },
  "la-granja": { slug: "la-granja", nombre: "La Granja", cut: 13111, sii: 16131 },
  "la-pintana": { slug: "la-pintana", nombre: "La Pintana", cut: 13112, sii: 16154 },
  "la-reina": { slug: "la-reina", nombre: "La Reina", cut: 13113, sii: 15132 },
  "lo-barnechea": { slug: "lo-barnechea", nombre: "Lo Barnechea", cut: 13115, sii: 15161 },
  "lo-espejo": { slug: "lo-espejo", nombre: "Lo Espejo", cut: 13116, sii: 16164 },
  "lo-prado": { slug: "lo-prado", nombre: "Lo Prado", cut: 13117, sii: 14155 },
  macul: { slug: "macul", nombre: "Macul", cut: 13118, sii: 15151 },
  "pedro-aguirre-cerda": { slug: "pedro-aguirre-cerda", nombre: "Pedro Aguirre Cerda", cut: 13121, sii: 16162 },
  penalolen: { slug: "penalolen", nombre: "Peñalolén", cut: 13122, sii: 15152 },
  pudahuel: { slug: "pudahuel", nombre: "Pudahuel", cut: 13124, sii: 14111 },
  "puente-alto": { slug: "puente-alto", nombre: "Puente Alto", cut: 13201, sii: 16301 },
  quilicura: { slug: "quilicura", nombre: "Quilicura", cut: 13125, sii: 14114 },
  "quinta-normal": { slug: "quinta-normal", nombre: "Quinta Normal", cut: 13126, sii: 14107 },
  recoleta: { slug: "recoleta", nombre: "Recoleta", cut: 13127, sii: 13159 },
  renca: { slug: "renca", nombre: "Renca", cut: 13128, sii: 14113 },
  "san-joaquin": { slug: "san-joaquin", nombre: "San Joaquín", cut: 13129, sii: 16163 },
  "san-miguel": { slug: "san-miguel", nombre: "San Miguel", cut: 13130, sii: 16106 },
  "san-ramon": { slug: "san-ramon", nombre: "San Ramón", cut: 13131, sii: 16153 },
  vitacura: { slug: "vitacura", nombre: "Vitacura", cut: 13132, sii: 15160 },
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
