// Baja la capa de zonas del PRC de Maipú desde el geoportal del MINVU (ArcGIS REST,
// IPT/PRC_RM_Sur, capa 10 «PRC_Maipú») y escribe data/normativa/maipu/prc-zonas.geojson
// con el mismo esquema de propiedades que data/prc-zonas.geojson (zonaMinvu, uso, edificacion,
// nombre y, si corresponde, zonaPRC con la sigla de la zona de la ordenanza).
// Uso:
//   node scripts/datos/prc-maipu.ts              usa la copia en caché si existe
//   node scripts/datos/prc-maipu.ts --refrescar  vuelve a consultar el geoportal
// La respuesta cruda queda en scripts/datos/.cache-prc-maipu/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const CAPA = "https://geoide.minvu.cl/server/rest/services/IPT/PRC_RM_Sur/MapServer/10";
const CACHE = join(import.meta.dirname, ".cache-prc-maipu", "zonas-minvu.geojson");
const SALIDA = join(import.meta.dirname, "..", "..", "data", "normativa", "maipu", "prc-zonas.geojson");

// En Maipú el atributo ZONA de la capa MINVU ya es la sigla de la zona de uso de suelo de la Ordenanza Local
// (D.A. 6.383/2004, art. 34 y art. 41). Solo se cargaron las zonas cuyo cuadro de usos se pudo leer con certeza
// (ver data/normativa/maipu/prc-usos.json). Lo que no está aquí queda SIN zonaPRC y el filtro lo trata como
// «ambiguo» con derivación a la DOM:
//  - «ZH-1» (Santa Ana de Chena): el cuadro del art. 34 está impreso con filas superpuestas en el PDF oficial
//    y no se puede leer con certeza;
//  - «ZE-3», «ZE-4» y «ZE-11» (parques y áreas verdes del PRMS, art. 5.2.3 y siguientes): rigen el PRMS y la LGUC;
//  - «ZE-8» (áreas verdes comunales): su fila remite a los arts. 2.1.30 y 2.1.31 de la OGUC (Modificación N° 2);
//  - «ZE-12» (equipamiento exclusivo El Almendral, Modificación N° 1): no se encontró su cuadro de usos;
//  - «AR-3», «AR-4» y «AR-6B» (áreas de riesgo y restricción, art. 47): rigen el PRMS y los organismos sectoriales.
const ZONAS_CARGADAS = new Set([
  "ZC-1", "ZC-2", "ZC-3", "ZC-4",
  "ZH-2", "ZH-3", "ZH-4", "ZH-5", "ZH-6", "ZH-7", "ZH-8", "ZH-9", "ZH-10",
  "ZI-1", "ZI-2", "ZI-3",
  "ZE-1", "ZE-2", "ZE-5", "ZE-6", "ZE-7", "ZE-9", "ZE-10",
  "ZCH",
]);

interface FeatureMinvu {
  type: "Feature";
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, string | number | null>;
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pedir(url: URL): Promise<{ features?: FeatureMinvu[] }> {
  // Servicio público: reintenta con pausa creciente ante 429 / 5xx.
  for (let intento = 0; ; intento++) {
    const res = await fetch(url);
    if (res.ok) return (await res.json()) as { features?: FeatureMinvu[] };
    if ((res.status === 429 || res.status >= 500) && intento < 5) {
      await esperar(2000 * (intento + 1));
      continue;
    }
    throw new Error(`MINVU respondió ${res.status}`);
  }
}

async function bajar(): Promise<{ type: string; features: FeatureMinvu[] }> {
  const features: FeatureMinvu[] = [];
  // maxRecordCount de la capa es 2000; Maipú tiene 778 polígonos. Se pagina igual.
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
    const pagina = await pedir(url);
    if (!pagina.features) throw new Error(`Respuesta inesperada del MINVU: ${JSON.stringify(pagina).slice(0, 300)}`);
    features.push(...pagina.features);
    if (pagina.features.length < 1000) break;
    await esperar(1000);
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
      return {
        type: "Feature" as const,
        properties: {
          zonaMinvu,
          uso: zonaMinvu,
          edificacion: "",
          ...(ZONAS_CARGADAS.has(zonaMinvu) ? { zonaPRC: zonaMinvu } : {}),
          nombre: String(f.properties.NOM ?? zonaMinvu).replace(/\s+/g, " ").trim(),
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
        comuna: "Maipú",
        fuente: {
          nombre: "PRC Maipú, capa MINVU",
          detalle:
            "Geoportal IDE MINVU, IPT/PRC_RM_Sur capa 10 «PRC_Maipú». Todos los polígonos traen P_DO 13/11/2004 (Decreto alcaldicio 6.383, D.O. 13-11-2004) aunque el PRC tiene modificaciones posteriores (N°1 El Almendral/ZE-12, N°2 de 2012, N°3 de 2009 solo vialidad y N°4 de 2024 solo alturas); la capa no indica si incorpora los cambios de zonificación de la Modificación N°2. Ante duda prima el plano oficial de la Municipalidad.",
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
