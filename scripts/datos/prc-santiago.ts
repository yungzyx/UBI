// Baja la capa de zonas del PRC de Santiago desde el geoportal del MINVU (ArcGIS REST,
// IPT/PRC_RM_Norte, capa 31 «PRC_Santiago») y escribe data/normativa/santiago/prc-zonas.geojson
// con el mismo esquema de propiedades que data/prc-zonas.geojson (zonaMinvu, uso, edificacion,
// nombre y, si corresponde, zonaPRC con la sigla de la zona de la ordenanza).
// Uso:
//   node scripts/datos/prc-santiago.ts              usa la copia en caché si existe
//   node scripts/datos/prc-santiago.ts --refrescar  vuelve a consultar el geoportal
// La respuesta cruda queda en scripts/datos/.cache-prc-santiago/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const CAPA = "https://geoide.minvu.cl/server/rest/services/IPT/PRC_RM_Norte/MapServer/31";
const CACHE = join(import.meta.dirname, ".cache-prc-santiago", "zonas-minvu.geojson");
const SALIDA = join(import.meta.dirname, "..", "..", "data", "normativa", "santiago", "prc-zonas.geojson");

// La capa del MINVU solo trae las zonas generales del art. 29 de la Ordenanza Local (A, B, D, E, F, G, H) y
// variantes con sufijo; NO trae los Sectores Especiales, las Zonas de Conservación Histórica, las Zonas Típicas ni
// los Inmuebles de Conservación Histórica (Plano PRS-02H), que tienen normas de uso propias. Por eso la tabla
// data/normativa/santiago/prc-usos.json carga la zona general y advierte del resto en cada razón.
// Solo se asigna zonaPRC a las zonas con cuadro propio en el art. 30 (A, B, D, E, F). Lo demás queda SIN zonaPRC y
// el filtro lo trata como «ambiguo» con derivación a la DOM:
//  - «G»: la capa trae la descripción de 1990 (equipamiento de culto, educación, oficina…) y la ordenanza refundida
//    de junio 2026 dice solo «Espacio Público» y «Areas Verdes»; las dos fuentes se contradicen;
//  - «H» (Club Hípico): el art. 30 remite al art. 5.2.4.1 del PRMS, que no se cargó;
//  - sufijos «-EI» (A-EI, B-EI, D-EI, E-EI: equipamiento intercomunal) y «-PqI / -PqM / -PqC» (parques
//    intercomunales, metropolitano y comunal): no existen como zonas en la ordenanza, dependen del PRMS.
const ZONAS_CON_CUADRO = new Set(["A", "B", "D", "E"]);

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
  // maxRecordCount de la capa es 2000; Santiago tiene 192 polígonos. Se pagina igual.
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

function siglaDeOrdenanza(zonaMinvu: string, nombre: string): string | undefined {
  if (ZONAS_CON_CUADRO.has(zonaMinvu)) return zonaMinvu;
  // La zona F de la ordenanza (cultura y deportes); su polígono del Parque O'Higgins viene nombrado «F-PqI».
  if (zonaMinvu === "F" && !/Pq/i.test(nombre)) return "F";
  return undefined;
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

  const features = crudo.features
    .filter((f) => f.geometry)
    .map((f) => {
      const zonaMinvu = String(f.properties.ZONA ?? "").trim();
      const nombre = String(f.properties.NOM ?? zonaMinvu).replace(/\s+/g, " ").trim() || zonaMinvu;
      const sigla = siglaDeOrdenanza(zonaMinvu, nombre);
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
        comuna: "Santiago",
        fuente: {
          nombre: "PRC Santiago, capa MINVU",
          detalle:
            "Geoportal IDE MINVU, IPT/PRC_RM_Norte capa 31 «PRC_Santiago». El atributo P_DO cita la Resolución 26 (D.O. 27-01-1990): es la zonificación general A, B, D, E, F, G, H. La capa no trae los Sectores Especiales, Zonas de Conservación Histórica, Zonas Típicas ni Inmuebles de Conservación Histórica del Plano PRS-02H, que tienen normas de uso propias. Ante duda prima el plano oficial de la Municipalidad.",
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
