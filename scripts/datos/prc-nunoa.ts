// Baja la capa de zonas del PRC de Ñuñoa desde el geoportal del MINVU (ArcGIS REST,
// IPT/PRC_RM_Norte, capa 17 «PRC_Ñuñoa») y escribe data/normativa/nunoa/prc-zonas.geojson
// con el mismo esquema de propiedades que data/prc-zonas.geojson (zonaMinvu, uso, edificacion,
// nombre y, si corresponde, zonaPRC con la sigla de la ordenanza).
// Uso:
//   node scripts/datos/prc-nunoa.ts              usa la copia en caché si existe
//   node scripts/datos/prc-nunoa.ts --refrescar  vuelve a consultar el geoportal
// La respuesta cruda queda en scripts/datos/.cache-prc-nunoa/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const CAPA = "https://geoide.minvu.cl/server/rest/services/IPT/PRC_RM_Norte/MapServer/17";
const CACHE = join(import.meta.dirname, ".cache-prc-nunoa", "zonas-minvu.geojson");
const SALIDA = join(import.meta.dirname, "..", "..", "data", "normativa", "nunoa", "prc-zonas.geojson");

// Código de la capa MINVU → sigla del art. 24 / art. 25 de la Ordenanza Local del PRC de Ñuñoa
// (texto refundido abril 2025). Lo que no está aquí queda SIN zonaPRC y el filtro lo trata como
// "ambiguo" con derivación a la DOM:
//  - zonas patrimoniales (MH-*, ZT-*, ICH-*, ZCH-*): rige el art. 31 («Usos de suelo: el existente a la
//    fecha de la declaratoria») y normas propias por inmueble o zona, que no se cargaron;
//  - «Áreas verdes», «PM y AP» (parques metropolitanos, PRMS art. 5.2.3), «CD», «UMCE», «UCH»
//    (predios de equipamiento específico) y «Z-US» (subsuelo de BNUP, art. 25).
const SIGLAS: Record<string, string> = {
  "Z-1": "Z-1",
  "Z-1A": "Z-1A",
  "Z-1B": "Z-1B",
  "Z-1C": "Z-1C",
  "Z-1D": "Z-1D",
  "Z-2": "Z-2",
  "Z-3": "Z-3",
  "Z-3A": "Z-3A",
  "Z-4": "Z-4",
  "Z-4m": "Z-4m",
  "Z-4A": "Z-4A",
  "Z-4B": "Z-4B",
  "Z-4C": "Z-4C",
  "Z-4C+R": "Z-4C+R",
  "Z-4C+RB": "Z-4C+RB",
  "Z-5": "Z-5",
  "Z-5A": "Z-5A",
  "Z-5B": "Z-5B",
  "Z-6": "Z-6",
  "ZI-1": "ZI-1",
  "ZR-1": "Z-R1",
};

interface FeatureMinvu {
  type: "Feature";
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, string | number | null>;
}

async function bajar(): Promise<{ type: string; features: FeatureMinvu[] }> {
  const features: FeatureMinvu[] = [];
  // maxRecordCount de la capa es 2000; Ñuñoa tiene ~1.700 polígonos. Se pagina igual.
  for (let offset = 0; ; offset += 1000) {
    const url = new URL(`${CAPA}/query`);
    url.search = new URLSearchParams({
      where: "1=1",
      outFields: "OBJECTID,ZONA,NOM",
      outSR: "4326",
      orderByFields: "OBJECTID",
      resultOffset: String(offset),
      resultRecordCount: "1000",
      f: "geojson",
    }).toString();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`MINVU respondió ${res.status}`);
    const pagina = (await res.json()) as { features?: FeatureMinvu[] };
    if (!pagina.features) throw new Error(`Respuesta inesperada del MINVU: ${JSON.stringify(pagina).slice(0, 300)}`);
    features.push(...pagina.features);
    if (pagina.features.length < 1000) break;
  }
  return { type: "FeatureCollection", features };
}

// 6 decimales (~10 cm) bastan para point-in-polygon y achican el archivo.
const redondear = (c: unknown): unknown =>
  Array.isArray(c) ? (typeof c[0] === "number" ? c.map((x: number) => Math.round(x * 1e6) / 1e6) : c.map(redondear)) : c;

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

  const features = crudo.features
    .filter((f) => f.geometry)
    .map((f) => {
      const zonaMinvu = String(f.properties.ZONA ?? "").trim();
      const sigla = SIGLAS[zonaMinvu];
      return {
        type: "Feature" as const,
        properties: {
          zonaMinvu,
          uso: zonaMinvu,
          edificacion: "",
          ...(sigla ? { zonaPRC: sigla } : {}),
          nombre: String(f.properties.NOM ?? zonaMinvu).trim(),
        },
        geometry: { type: f.geometry!.type, coordinates: redondear(f.geometry!.coordinates) },
      };
    });

  const fecha = new Date().toISOString().slice(0, 10);
  await mkdir(join(SALIDA, ".."), { recursive: true });
  await writeFile(
    SALIDA,
    JSON.stringify({
      type: "FeatureCollection",
      metadata: {
        comuna: "Ñuñoa",
        fuente: {
          nombre: "PRC Ñuñoa, capa MINVU",
          detalle:
            "Geoportal IDE MINVU, IPT/PRC_RM_Norte capa 17 «PRC_Ñuñoa». Los códigos de zona corresponden a la Modificación N°18 (D.O. 30-08-2019), aunque el atributo P_DO de la capa cite el Decreto 129/1989. Ante duda prima el plano oficial PRCÑ AU-33.",
          url: CAPA,
          fecha,
        },
      },
      features,
    }),
  );

  const conteo: Record<string, number> = {};
  for (const f of features) {
    const k = f.properties.zonaPRC ?? `(sin zonaPRC) ${f.properties.zonaMinvu}`;
    conteo[k] = (conteo[k] ?? 0) + 1;
  }
  console.log(`${features.length} polígonos → ${SALIDA}`, conteo);
}

await main();
