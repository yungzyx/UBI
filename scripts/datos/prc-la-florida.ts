// Baja la capa de zonas del PRC de La Florida desde el geoportal del MINVU (ArcGIS REST,
// IPT/PRC_RM_Sur, capa 5 «PRC_La_Florida») y escribe data/normativa/la-florida/prc-zonas.geojson
// con el mismo esquema de propiedades que data/prc-zonas.geojson (zonaMinvu, uso, edificacion,
// nombre y, si corresponde, zonaPRC con la sigla de la zona de la ordenanza).
// Uso:
//   node scripts/datos/prc-la-florida.ts              usa la copia en caché si existe
//   node scripts/datos/prc-la-florida.ts --refrescar  vuelve a consultar el geoportal
// La respuesta cruda queda en scripts/datos/.cache-prc-la-florida/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const CAPA = "https://geoide.minvu.cl/server/rest/services/IPT/PRC_RM_Sur/MapServer/5";
const CACHE = join(import.meta.dirname, ".cache-prc-la-florida", "zonas-minvu.geojson");
const SALIDA = join(import.meta.dirname, "..", "..", "data", "normativa", "la-florida", "prc-zonas.geojson");

// Código de la capa MINVU → sigla de la Ordenanza Local del PRC de La Florida (texto refundido septiembre 2016):
// áreas de uso de suelo del art. 27 (cuadros del art. 31), zonas del Sector Centro (art. 32 n° 9) y zonas con
// normas conjuntas del art. 32 (ESP, AV). Lo que no está aquí queda SIN zonaPRC y el filtro lo trata como
// «ambiguo» con derivación a la DOM:
//  - «PL» (plazas, 219 polígonos): la ordenanza las remite al art. 21 (espacio público) sin cuadro de usos;
//  - «ED» (zonas deportivas), «RI»/«RI-1»/«RI-2» (resguardo de infraestructura), «R-*» (restricciones y riesgos
//    del PRMS), «PEDC-3» (PRMS), «AV1.2», «AV1.3» (sin la cláusula «se prohíben todos los usos no indicados»):
//    se rigen por el PRMS o por usos complementarios al recinto; no se cargaron;
//  - «ZRM-DT» (Zona Residencial Mixta Departamental/Tobalaba): es posterior al texto refundido de 2016,
//    no figura en la ordenanza cargada.
// Detalle: la capa rotula con ZONA «ESP-2» a dos polígonos; uno se llama «ESP-1 Zona Especial (manzana Cívica)»
// y está en Vicuña Mackenna con Cabildo (la manzana municipal), así que su sigla de ordenanza es ESP-1.
const SIGLAS: Record<string, string> = {
  "U-VEV1": "U-Vev1",
  "U-VEV2": "U-Vev2",
  "U-VEV3": "U-Vev3",
  "U-VEV4": "U-Vev4",
  "U-EC1": "U-EC1",
  "U-EC3": "U-EC3",
  "U-EC4": "U-EC4",
  "Z-AA1": "Z-AA1",
  "Z-AA2": "Z-AA2",
  "Z-AA+CB/CM": "Z-AA+CB/CM",
  "Z-AA+CM": "Z-AA+CM",
  "Z-AM": "Z-AM",
  "ESP-1": "ESP-1",
  "ESP-2": "ESP-2",
  "ESP-3": "ESP-3",
  "ESP-4": "ESP-4",
  "AV1.1": "AV1.1",
  AV2: "AV2",
  AV4: "AV4",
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
  // maxRecordCount de la capa es 2000; La Florida tiene 468 polígonos. Se pagina igual.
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
      const nombre = String(f.properties.NOM ?? zonaMinvu).replace(/\s+/g, " ").trim();
      // La capa rotula ESP-2 a la manzana cívica; su nombre dice ESP-1 y es la que corresponde a la ordenanza.
      const clave = zonaMinvu === "ESP-2" && nombre.startsWith("ESP-1") ? "ESP-1" : zonaMinvu;
      const sigla = SIGLAS[clave];
      // «uso» y «edificacion» como en el resto de las comunas: la capa de La Florida trae una sola zona
      // (las áreas E de edificación del art. 26 no vienen en la capa), así que edificacion queda vacío.
      return {
        type: "Feature" as const,
        properties: {
          zonaMinvu,
          uso: zonaMinvu,
          edificacion: "",
          ...(sigla ? { zonaPRC: sigla } : {}),
          nombre,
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
        comuna: "La Florida",
        fuente: {
          nombre: "PRC La Florida, capa MINVU",
          detalle:
            "Geoportal IDE MINVU, IPT/PRC_RM_Sur capa 5 «PRC_La_Florida» (P_DO 17/09/2001, Resolución GORE N° 47). La capa trae solo el plano de usos de suelo (áreas U y zonas conjuntas); no trae las áreas E de edificación ni las zonas posteriores al texto refundido de septiembre 2016 salvo ZRM-DT. La capa rotula con ZONA «ESP-2» a la manzana cívica (su nombre dice ESP-1); aquí se le asigna ESP-1. Ante duda prima el plano oficial PRLF-2 de la Municipalidad.",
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
