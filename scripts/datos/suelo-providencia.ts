// Valor de suelo del SII de una comuna: para un punto interior de cada manzana del Censo 2024
// (data/demanda/<slug>-manzanas.json) consulta en el visor público SII Mapas el Área Homogénea (AH)
// del Reavalúo No Agrícola 2022 y su valor unitario de terreno ($/m²). Guarda el resultado en
// data/costo/<slug>-suelo.json.
// Uso:
//   node scripts/datos/suelo-providencia.ts                   Providencia, reutiliza las respuestas en caché
//   node scripts/datos/suelo-providencia.ts --comuna nunoa    otra comuna de scripts/datos/comunas.ts
//   node scripts/datos/suelo-providencia.ts --refrescar       vuelve a consultar todos los puntos
// Consulta de a un punto con pausa, para no cargar el servicio del SII. Las respuestas quedan en
// scripts/datos/.cache-suelo/ (Providencia) o scripts/datos/.cache-suelo/<slug>/ (no se commitea).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { comunaDeArgs } from "./comunas.ts";

const SERVICIO = "https://www4.sii.cl/mapasui/services/data/mapasFacadeService/getFeatureInfo";
const VISOR = "https://www4.sii.cl/mapasui/internet/";
const CAPA = { layer: "sii:BR_CART_AH_MUESTRAS", style: "AH_MUESTRA_EAC_14_2022", eac: 14, eacano: 2022 };
const PAUSA_MS = 350;

const RAIZ = join(import.meta.dirname, "..", "..");

export interface MuestraSuelo {
  /** Id de la manzana censal, o "zona:<id>" si el punto es el centro de una zona de análisis. */
  manzana: string;
  coordenadas: [number, number];
  ah: string;
  valorM2: number;
  rangoSuperficie: string | null;
}

/** "$1.528.796" → 1528796 */
export function pesos(texto: string): number {
  return Number(texto.replace(/[^\d]/g, ""));
}

/** Extrae AH, valor y rango de la respuesta del visor; undefined si el punto no cae en un AH. */
export function leerRespuesta(r: unknown): { ah: string; valorM2: number; rangoSuperficie: string | null } | undefined {
  const capas = (r as { data?: { datosCapas?: { datos?: { etiqueta: string; valor: string }[] }[] } })?.data?.datosCapas;
  const datos = capas?.[0]?.datos;
  if (!datos) return undefined;
  const campo = (e: string) => datos.find((d) => d.etiqueta.toLowerCase().includes(e))?.valor?.trim();
  const ah = campo("código área homogénea");
  const valor = campo("valor m²");
  if (!ah || !valor) return undefined;
  return { ah, valorM2: pesos(valor), rangoSuperficie: campo("rango")?.replace(/\s+/g, " ") ?? null };
}

async function consultar([lng, lat]: [number, number], comunaSii: number): Promise<unknown> {
  const d = 0.0005; // ventana de ~100 m; el "clic" va al centro
  const res = await fetch(SERVICIO, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (UBI datos)" },
    body: JSON.stringify({
      metaData: {
        namespace: "cl.sii.sdi.lob.bbrr.mapas.data.api.interfaces.MapasFacadeService/getFeatureInfo",
        conversationId: "UNAUTHENTICATED",
        transactionId: "ubi",
        page: null,
      },
      data: {
        clickInfo: {
          x: 50,
          y: 50,
          southwestx: lat - d,
          southwesty: lng - d,
          northeastx: lat + d,
          northeasty: lng + d,
          layer: null,
          width: 101,
          height: 101,
          servicios: [{ comuna: comunaSii, ...CAPA }],
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`SII respondió ${res.status}`);
  return res.json();
}

async function main() {
  const refrescar = process.argv.includes("--refrescar");
  const comuna = comunaDeArgs();
  if (comuna.sii == null) throw new Error(`Falta el código SII de ${comuna.nombre} en scripts/datos/comunas.ts`);
  const comunaSii = comuna.sii;
  const MANZANAS = join(RAIZ, "data", "demanda", `${comuna.slug}-manzanas.json`);
  const ZONAS = join(RAIZ, "data", "zonas", `${comuna.slug}.json`);
  // Providencia conserva la caché histórica en la raíz; las demás comunas usan un subdirectorio.
  const CACHE = join(import.meta.dirname, ".cache-suelo", ...(comuna.slug === "providencia" ? [] : [comuna.slug]));
  const SALIDA = join(RAIZ, "data", "costo", `${comuna.slug}-suelo.json`);
  const manzanas = JSON.parse(await readFile(MANZANAS, "utf8")) as {
    features: (Feature<Polygon | MultiPolygon> & { id: string })[];
  };
  await mkdir(CACHE, { recursive: true });

  // Zonas de análisis: solo las comunas que ya tienen data/zonas/<slug>.json.
  const zonas = existsSync(ZONAS)
    ? (JSON.parse(await readFile(ZONAS, "utf8")) as { zonas: { id: string; centroide: [number, number] }[] })
    : { zonas: [] };

  // Puntos a consultar: uno interior por manzana censal y el centro de cada zona de análisis (hay zonas
  // angostas, como franjas a lo largo de avenidas, que no contienen el centro de ninguna manzana).
  const puntos = [
    ...manzanas.features.map((m) => ({
      id: m.id,
      punto: turf.pointOnFeature(m).geometry.coordinates.map((x) => Number(x.toFixed(6))) as [number, number],
    })),
    ...zonas.zonas.map((z) => ({ id: `zona:${z.id}`, punto: z.centroide })),
  ];

  const muestras: MuestraSuelo[] = [];
  let sinAh = 0;
  let consultas = 0;
  for (const m of puntos) {
    const punto = m.punto;
    const archivo = join(CACHE, `${m.id.replace(":", "_")}.json`);
    let r: unknown;
    if (!refrescar && existsSync(archivo)) {
      r = JSON.parse(await readFile(archivo, "utf8"));
    } else {
      r = await consultar(punto, comunaSii);
      await writeFile(archivo, JSON.stringify(r));
      consultas++;
      await new Promise((ok) => setTimeout(ok, PAUSA_MS));
      if (consultas % 100 === 0) console.log(`${consultas} consultas…`);
    }
    const leido = leerRespuesta(r);
    if (!leido) {
      sinAh++;
      continue;
    }
    muestras.push({ manzana: m.id, coordenadas: punto, ...leido });
  }

  const ahs: Record<string, { valorM2: number; rangoSuperficie: string | null; manzanas: number }> = {};
  for (const s of muestras) {
    ahs[s.ah] ??= { valorM2: s.valorM2, rangoSuperficie: s.rangoSuperficie, manzanas: 0 };
    if (!s.manzana.startsWith("zona:")) ahs[s.ah].manzanas++;
  }

  await mkdir(join(SALIDA, ".."), { recursive: true });
  await writeFile(
    SALIDA,
    JSON.stringify({
      fuente: {
        nombre: "SII, Reavalúo No Agrícola 2022: valor unitario de terreno por Área Homogénea (planos de precios)",
        detalle:
          `Consultado en SII Mapas, capa «Áreas Homogéneas RAV NA 2022», en un punto interior de cada manzana del Censo 2024 de ${comuna.nombre}${zonas.zonas.length ? " y en el centro de cada zona de análisis" : ""}. Valores en pesos por m² de terreno, moneda del segundo semestre de 2021 (Res. Ex. SII N° 143 de 2021, anexo 1). Es valor fiscal de suelo, no precio de arriendo.`,
        url: VISOR,
        fecha: "2021-12-31",
      },
      ahs,
      muestras,
    }) + "\n",
  );
  console.log(`${muestras.length} puntos con AH (${Object.keys(ahs).length} AH distintas), ${sinAh} sin AH → ${SALIDA}`);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await main();
