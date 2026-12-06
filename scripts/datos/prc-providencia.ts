// Baja la capa de zonas de uso de suelo del PRC de Providencia desde el geoportal del MINVU
// (ArcGIS REST, IPT/PRC_RM_Norte, capa 21) y la guarda como GeoJSON en
// data/normativa/providencia/zonas.json.
// Uso:
//   node scripts/datos/prc-providencia.ts              usa la copia en caché si existe
//   node scripts/datos/prc-providencia.ts --refrescar  vuelve a consultar el geoportal
// La respuesta cruda queda en scripts/datos/.cache-prc/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const CAPA = "https://geoide.minvu.cl/server/rest/services/IPT/PRC_RM_Norte/MapServer/21";
const CACHE = join(import.meta.dirname, ".cache-prc", "zonas-minvu.geojson");
const SALIDA = join(import.meta.dirname, "..", "..", "data", "normativa", "providencia", "zonas.json");

interface FeatureMinvu {
  type: "Feature";
  geometry: unknown;
  properties: Record<string, string | number | null>;
}

async function bajar(): Promise<{ type: string; features: FeatureMinvu[] }> {
  const features: FeatureMinvu[] = [];
  // MaxRecordCount de la capa es 2000; la comuna tiene ~270 polígonos, pero se pagina igual.
  for (let offset = 0; ; offset += 1000) {
    const url = new URL(`${CAPA}/query`);
    url.search = new URLSearchParams({
      where: "1=1",
      outFields: "ZONA,NOM,UPERM,UPROH,P_DO,N_DOC,T_DO,OBS",
      outSR: "4326",
      orderByFields: "OBJECTID",
      resultOffset: String(offset),
      resultRecordCount: "1000",
      f: "geojson",
    }).toString();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`MINVU respondió ${res.status}`);
    const pagina = (await res.json()) as { features?: FeatureMinvu[]; error?: unknown };
    if (!pagina.features) throw new Error(`Respuesta inesperada del MINVU: ${JSON.stringify(pagina).slice(0, 300)}`);
    features.push(...pagina.features);
    if (pagina.features.length < 1000) break;
  }
  return { type: "FeatureCollection", features };
}

async function main() {
  const refrescar = process.argv.includes("--refrescar");
  let crudo: { features: FeatureMinvu[] };
  if (!refrescar && existsSync(CACHE)) {
    crudo = JSON.parse(await readFile(CACHE, "utf8"));
  } else {
    crudo = await bajar();
    await mkdir(join(CACHE, ".."), { recursive: true });
    await writeFile(CACHE, JSON.stringify(crudo));
  }

  const features = crudo.features.map((f, i) => ({
    type: "Feature" as const,
    id: i + 1,
    geometry: f.geometry,
    properties: {
      zona: String(f.properties.ZONA ?? "").trim(),
      nombre: String(f.properties.NOM ?? "").trim(),
    },
  }));

  const conteo: Record<string, number> = {};
  for (const f of features) conteo[f.properties.zona] = (conteo[f.properties.zona] ?? 0) + 1;

  await mkdir(join(SALIDA, ".."), { recursive: true });
  await writeFile(
    SALIDA,
    JSON.stringify({
      type: "FeatureCollection",
      fuente: {
        nombre: "MINVU, geoportal IDE: PRC de Providencia (capa PRC_Providencia)",
        detalle:
          "Georreferenciación referencial del MINVU según planos y ordenanza del PRCP 2007. Puede no incluir modificaciones recientes ni las zonas patrimoniales (ZUSP); ante duda, prima el plano oficial L3.",
        url: CAPA,
        fecha: new Date().toISOString().slice(0, 10),
      },
      conteo,
      features,
    }) + "\n",
  );
  console.log(`${features.length} polígonos → ${SALIDA}`);
  console.log(conteo);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await main();
