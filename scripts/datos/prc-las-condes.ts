// Baja la capa de zonas del PRC de Las Condes desde el geoportal del MINVU (ArcGIS REST,
// IPT/PRC_RM_Norte, capa 11 «PRC_Las_Condes») y escribe data/normativa/las-condes/prc-zonas.geojson
// con el mismo esquema de propiedades que data/prc-zonas.geojson (zonaMinvu, uso, edificacion,
// nombre y, si corresponde, zonaPRC con la sigla de la zona de uso de suelo de la ordenanza).
// Uso:
//   node scripts/datos/prc-las-condes.ts              usa la copia en caché si existe
//   node scripts/datos/prc-las-condes.ts --refrescar  vuelve a consultar el geoportal
// La respuesta cruda queda en scripts/datos/.cache-prc-las-condes/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const CAPA = "https://geoide.minvu.cl/server/rest/services/IPT/PRC_RM_Norte/MapServer/11";
const CACHE = join(import.meta.dirname, ".cache-prc-las-condes", "zonas-minvu.geojson");
const SALIDA = join(import.meta.dirname, "..", "..", "data", "normativa", "las-condes", "prc-zonas.geojson");

// La capa trae el código «zona de uso / área de edificación» (p. ej. «UC2/EAa+cm»). Las normas de uso de suelo
// de la ordenanza (art. 40) están por zona de uso, no por área de edificación, así que zonaPRC es la parte de
// uso con la sigla de la ordenanza. Solo se cargaron las 9 zonas de vivienda y comercio del art. 40 (U-M, U-V,
// U-V1, U-V2, U-V3, U-VO, U-C1, U-C2, U-C3). Lo que no está aquí queda SIN zonaPRC y el filtro lo trata como
// «ambiguo» con derivación a la DOM:
//  - «AV» (áreas verdes): no es una zona de uso con cuadro propio en el art. 40;
//  - zonas especiales de equipamiento específico (UEe1 hospitales y colegios, UEe2 deportivo, UEe3 parques,
//    UEe5 interés patrimonial): no se cargaron sus cuadros;
//  - «UEe4»: la capa le pone el nombre «Zona Especial 5 … Áreas de Interés Patrimonial» (contradice su propio
//    código); no se puede saber a qué cuadro corresponde.
const USO_A_SIGLA: Record<string, string> = {
  UM: "U-M",
  UV: "U-V",
  UV1: "U-V1",
  UV2: "U-V2",
  UV3: "U-V3",
  UVO: "U-VO",
  UC1: "U-C1",
  UC2: "U-C2",
  UC3: "U-C3",
};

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
  // maxRecordCount de la capa es 2000; Las Condes tiene 424 polígonos. Se pagina igual.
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
      const sigla = USO_A_SIGLA[zonaMinvu.split("/")[0]];
      return {
        type: "Feature" as const,
        properties: {
          zonaMinvu,
          uso: zonaMinvu.split("/")[0],
          edificacion: zonaMinvu.split("/")[1] ?? "",
          ...(sigla ? { zonaPRC: sigla } : {}),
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
        comuna: "Las Condes",
        fuente: {
          nombre: "PRC Las Condes, capa MINVU",
          detalle:
            "Geoportal IDE MINVU, IPT/PRC_RM_Norte capa 11 «PRC_Las_Condes». El atributo P_DO cita la Resolución 8/95 (D.O. 13-06-1995) y la capa trae áreas de edificación creadas por modificaciones posteriores; los planos vigentes son los MPRCLC-2010 (Modificación N°8) y los de la Modificación N°10 (2022). Ante duda prima el plano oficial de la Municipalidad.",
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
