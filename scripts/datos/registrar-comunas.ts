// Registra en el código las comunas cuyos datos ya están en data/ (los que generan los scripts de este
// directorio) escribiendo cuatro archivos generados, para no editar a mano 34 filas de imports:
//   src/lib/comunas.generado.ts                  nombre, CUT y archivo de zonas de cada comuna
//   src/lib/normativa/tablas.generado.ts          tabla de usos del PRC de cada comuna
//   src/lib/evaluadores/datos-comunas.generado.ts censo, OSM, transporte y suelo de cada comuna
//   src/lib/agentes/lugares.generado.ts           gazetteer de cada comuna y cómo se escribe su nombre
// Una comuna entra solo si tiene TODOS sus archivos: así una descarga a medias no rompe el build.
// Las cuatro comunas con integración manual (providencia, nunoa, las-condes y la-florida) no se generan.
// Uso: node scripts/datos/registrar-comunas.ts
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { COMUNAS } from "./comunas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const MANUALES = new Set(["providencia", "nunoa", "las-condes", "la-florida"]);

const archivos = (slug: string) => ({
  zonas: `data/zonas-${slug}.geojson`,
  usos: `data/normativa/${slug}/prc-usos.json`,
  censo: `data/demanda/${slug}-manzanas.json`,
  osm: `data/competencia/${slug}-osm.json`,
  transporte: `data/accesibilidad/${slug}-transporte.json`,
  suelo: `data/costo/${slug}-suelo.json`,
  lugares: `data/demo-cache/lugares-${slug}.json`,
});

const completas = Object.values(COMUNAS).filter((c) => {
  if (MANUALES.has(c.slug)) return false;
  const faltan = Object.entries(archivos(c.slug)).filter(([, ruta]) => !existsSync(join(RAIZ, ruta)));
  if (faltan.length) console.log(`  ${c.slug}: falta ${faltan.map(([k]) => k).join(", ")}; no se registra`);
  return faltan.length === 0;
});

const id = (slug: string) => slug.replace(/-(\w)/g, (_, l: string) => l.toUpperCase());
const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const CABECERA = "// GENERADO por scripts/datos/registrar-comunas.ts: no editar a mano.\n";

const comunasTs =
  `${CABECERA}// Comunas cargadas con datos generados (el resto, a mano, está en comunas.ts).\n` +
  `export const COMUNAS_GENERADAS = {\n` +
  completas.map((c) => `  "${c.slug}": { nombre: "${c.nombre}", cut: "${c.cut}", archivoZonas: "zonas-${c.slug}.geojson" },`).join("\n") +
  `\n} as const;\n`;

const usosTs =
  `${CABECERA}` +
  completas.map((c) => `import usos_${id(c.slug)} from "../../../data/normativa/${c.slug}/prc-usos.json";`).join("\n") +
  `\n\n/** Tablas de usos sin validar (tabla.ts las valida con el esquema). */\nexport const USOS_GENERADOS: Record<string, unknown> = {\n` +
  completas.map((c) => `  "${c.slug}": usos_${id(c.slug)},`).join("\n") +
  `\n};\n`;

const datosTs =
  `${CABECERA}` +
  completas
    .flatMap((c) => [
      `import censo_${id(c.slug)} from "../../../data/demanda/${c.slug}-manzanas.json";`,
      `import osm_${id(c.slug)} from "../../../data/competencia/${c.slug}-osm.json";`,
      `import transporte_${id(c.slug)} from "../../../data/accesibilidad/${c.slug}-transporte.json";`,
      `import suelo_${id(c.slug)} from "../../../data/costo/${c.slug}-suelo.json";`,
    ])
    .join("\n") +
  `\n\nexport interface DatosComunaGenerada {\n  nombre: string;\n  cut: number;\n  censo: unknown;\n  osm: unknown;\n  transporte: unknown;\n  suelo: unknown;\n}\n\n` +
  `export const DATOS_GENERADOS: DatosComunaGenerada[] = [\n` +
  completas
    .map(
      (c) =>
        `  { nombre: "${c.nombre}", cut: ${c.cut}, censo: censo_${id(c.slug)}, osm: osm_${id(c.slug)}, transporte: transporte_${id(c.slug)}, suelo: suelo_${id(c.slug)} },`,
    )
    .join("\n") +
  `\n];\n`;

const lugaresTs =
  `${CABECERA}` +
  completas.map((c) => `import lugares_${id(c.slug)} from "@data/demo-cache/lugares-${c.slug}.json";`).join("\n") +
  `\n\n/** Lugares de las comunas generadas (el tipo Lugar está en lugares.ts). */\nexport const LUGARES_GENERADOS: unknown[] = [\n` +
  completas.map((c) => `  ...lugares_${id(c.slug)}.lugares,`).join("\n") +
  `\n];\n\n/** Cómo se escribe cada comuna (normalizado: sin tildes y con «ñ» → «n»). */\nexport const NOMBRES_COMUNA_GENERADOS: Record<string, string[]> = {\n` +
  completas.map((c) => `  "${c.slug}": ["${sinTildes(c.nombre)}"],`).join("\n") +
  `\n};\n`;

await writeFile(join(RAIZ, "src/lib/comunas.generado.ts"), comunasTs);
await writeFile(join(RAIZ, "src/lib/normativa/tablas.generado.ts"), usosTs);
await writeFile(join(RAIZ, "src/lib/evaluadores/datos-comunas.generado.ts"), datosTs);
await writeFile(join(RAIZ, "src/lib/agentes/lugares.generado.ts"), lugaresTs);
console.log(`${completas.length} comunas registradas: ${completas.map((c) => c.slug).join(", ")}`);
