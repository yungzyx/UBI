// Baja el listado oficial de códigos de actividad económica del SII (CIIU4.CL 2012, vigente desde
// el 01-11-2018) y lo guarda ordenado en data/giros/sii-actividades.json.
// Uso:
//   node scripts/datos/giros-sii.ts              usa la copia en caché si existe
//   node scripts/datos/giros-sii.ts --refrescar  vuelve a bajar la página del SII
// La página cruda queda en scripts/datos/.cache-sii/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const URL_SII = "https://www.sii.cl/ayudas/ayudas_por_servicios/1956-codigos-1959.html";
const CACHE = join(import.meta.dirname, ".cache-sii", "codigos.html");
const SALIDA = join(import.meta.dirname, "..", "..", "data", "giros", "sii-actividades.json");

export interface ActividadSii {
  codigo: string; // 6 dígitos, ej. "561000"
  glosa: string;
  rubro: string; // sección CIIU, ej. "ACTIVIDADES DE ALOJAMIENTO Y DE SERVICIO DE COMIDAS"
  grupo: string; // encabezado de la tabla del SII sobre el código
  afectoIva: string; // "SI", "NO" o "G" (según el SII)
  categoriaTributaria: string; // "1", "2" o "G"
}

const ENTIDADES: Record<string, string> = {
  nbsp: " ", amp: "&", quot: '"', lt: "<", gt: ">",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ", Uuml: "Ü",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü",
};

export function limpiar(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|[a-zA-Z]+);/g, (m, e: string) =>
      e.startsWith("#") ? String.fromCharCode(Number(e.slice(1))) : (ENTIDADES[e] ?? m),
    )
    .replace(/\s+/g, " ")
    .trim();
}

/** Recorre las filas de la tabla del SII: encabezados de rubro (th), de grupo («Código | …») y códigos. */
export function parsear(html: string): ActividadSii[] {
  const actividades: ActividadSii[] = [];
  let rubro = "";
  let grupo = "";
  for (const [, fila] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const th = fila.match(/<th[^>]*>([\s\S]*?)<\/th>/);
    if (th) {
      rubro = limpiar(th[1]);
      continue;
    }
    const celdas = [...fila.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => limpiar(c[1]));
    if (celdas.length < 2) continue;
    if (/^C[óo]digo$/i.test(celdas[0])) {
      grupo = celdas[1];
      continue;
    }
    if (!/^\d{6}$/.test(celdas[0])) continue;
    actividades.push({
      codigo: celdas[0],
      glosa: celdas[1],
      rubro,
      grupo,
      afectoIva: celdas[2] ?? "",
      categoriaTributaria: celdas[3] ?? "",
    });
  }
  return actividades;
}

async function main() {
  const refrescar = process.argv.includes("--refrescar");
  let html: string;
  if (!refrescar && existsSync(CACHE)) {
    html = await readFile(CACHE, "utf8");
  } else {
    const res = await fetch(URL_SII, { headers: { "User-Agent": "Mozilla/5.0 (UBI datos)" } });
    if (!res.ok) throw new Error(`SII respondió ${res.status}`);
    html = await res.text();
    await mkdir(join(CACHE, ".."), { recursive: true });
    await writeFile(CACHE, html);
  }
  const actividades = parsear(html);
  const codigos = new Set(actividades.map((a) => a.codigo));
  if (codigos.size !== actividades.length) throw new Error("Hay códigos repetidos en la página del SII");
  await mkdir(join(SALIDA, ".."), { recursive: true });
  await writeFile(
    SALIDA,
    JSON.stringify(
      {
        fuente: {
          nombre: "SII, códigos de actividad económica (CIIU4.CL 2012)",
          detalle: "Listado completo vigente desde el 01-11-2018",
          url: URL_SII,
          fecha: new Date().toISOString().slice(0, 10),
        },
        total: actividades.length,
        actividades,
      },
      null,
      2,
    ) + "\n",
  );
  const rubros = new Set(actividades.map((a) => a.rubro));
  console.log(`${actividades.length} actividades en ${rubros.size} rubros → ${SALIDA}`);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await main();
