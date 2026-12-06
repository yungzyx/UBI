// Baja la capa de zonas del PRC de San Bernardo desde el geoportal del MINVU (ArcGIS REST,
// IPT/PRC_RM_Sur, capa 21 «PRC_San_Bernardo») y escribe data/normativa/san-bernardo/prc-zonas.geojson
// con el mismo esquema de propiedades que data/prc-zonas.geojson (zonaMinvu, uso, edificacion,
// nombre y, si corresponde, zonaPRC con la sigla de la zona de la ordenanza).
// Uso:
//   node scripts/datos/prc-san-bernardo.ts              usa la copia en caché si existe
//   node scripts/datos/prc-san-bernardo.ts --refrescar  vuelve a consultar el geoportal
// La respuesta cruda queda en scripts/datos/.cache-prc-san-bernardo/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// San Bernardo está en la provincia del Maipo: su capa vive en PRC_RM_Sur (no en PRC_RM_Norte).
const CAPA = "https://geoide.minvu.cl/server/rest/services/IPT/PRC_RM_Sur/MapServer/21";
const CACHE = join(import.meta.dirname, ".cache-prc-san-bernardo", "zonas-minvu.geojson");
const SALIDA = join(import.meta.dirname, "..", "..", "data", "normativa", "san-bernardo", "prc-zonas.geojson");

// El atributo ZONA de la capa ya es la sigla de la ordenanza (ZU1.1, ZUE5, ZI2…). Solo se cargaron las zonas
// cuyo texto de uso de suelo se leyó completo (art. 55 a 75 y 76 de la Ordenanza Local, y las subzonas ZU5-2 y
// ZU7-1 del D.S. N° 34/2017). Lo que no está aquí queda SIN zonaPRC y el filtro lo trata como «ambiguo» con
// derivación a la DOM:
//  - ZE2 (equipamiento metropolitano), ZE5 (cerros isla y áreas verdes), ZE7 (derrumbe) y FFCC (franja
//    ferroviaria): la ordenanza remite al PRMS (cap. 5, art. 5.2.3.2, 8.2.1.2 y 8.4.1.1), que no se cargó;
//  - ZE3 (interés comunal y conservación histórica): el art. 78 dice que sus usos se rigen por la zona donde
//    está cada predio, que no se puede deducir solo con la capa;
//  - ZE4 (transferencia de pasajeros y de carga): el art. 44 condiciona sus usos a la aprobación de la DOM;
//  - PP-1, PP-2, PP-3 (parques) y EP (espacio público): no son zonas de uso con cuadro propio en la ordenanza.
const SIGLAS = new Set([
  "ZU1.1", "ZU1.2", "ZU1.3", "ZU2", "ZU3", "ZU4", "ZU5", "ZU5-2", "ZU6", "ZU7", "ZU7-1", "ZU8", "ZU9", "ZU10", "ZU11",
  "ZUE1", "ZUE2", "ZUE3", "ZUE4", "ZUE5", "ZUE6", "ZI1", "ZI2", "ZE1",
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
  // maxRecordCount de la capa es 2000; San Bernardo tiene 88 polígonos. Se pagina igual.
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
          ...(SIGLAS.has(zonaMinvu) ? { zonaPRC: zonaMinvu } : {}),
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
        comuna: "San Bernardo",
        fuente: {
          nombre: "PRC San Bernardo y Lo Herrera, capa MINVU",
          detalle:
            "Geoportal IDE MINVU, IPT/PRC_RM_Sur capa 21 «PRC_San_Bernardo». Todos los polígonos citan en el atributo P_DO el D.A. 3.855 (D.O. 13-06-2006), pero la capa ya incluye las subzonas ZU5-2 (2 polígonos) y ZU7-1 del D.S. N° 34/2017 (D.O. 20-09-2017) y la ampliación de ZU5-2 a El Mariscal 3 y 4 (D.S. N° 29/2022, D.O. 22-07-2022). Los límites exactos son los del plano PRC-SB-01 de la Municipalidad; ante duda prima el plano oficial.",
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
