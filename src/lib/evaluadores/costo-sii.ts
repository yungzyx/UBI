import * as turf from "@turf/turf";
import { sueloUBI as sueloJson } from "./datos-comunas";
import { zonasProvidencia } from "@/lib/normativa/grilla";
import { aligerarEvidencia } from "./evidencia-ligera";
import { crearIndice } from "./indice-espacial";
import { percentil } from "./percentil";
import type { Evaluador, Evidencia, Fuente, Perfil, ResultadoEvaluador, Zona } from "@/lib/types";

// Evaluador de Costo: valor fiscal del suelo (SII) en la zona, como indicador relativo de lo caro que es
// instalarse ahí. No es un precio de arriendo: no se compara contra el presupuesto del perfil.

export interface MuestraSuelo {
  manzana: string;
  coordenadas: [number, number];
  ah: string;
  valorM2: number;
  rangoSuperficie: string | null;
}

export const suelo = sueloJson as unknown as {
  fuente: Fuente;
  ahs: Record<string, { valorM2: number; rangoSuperficie: string | null; manzanas: number }>;
  muestras: MuestraSuelo[];
};
const FUENTE = suelo.fuente;

/** Si ninguna muestra cae dentro de la zona, se usa la más cercana a menos de esta distancia del centro. */
export const DISTANCIA_MAXIMA_MUESTRA_M = 300;

const mediana = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Muestras (una por manzana) dentro de la zona; si no hay, la más cercana al centro dentro del umbral. */
const indiceMuestras = crearIndice(suelo.muestras, (m) => m.coordenadas);

export function muestrasDeZona(zona: Pick<Zona, "geometria" | "centroide">): { muestras: MuestraSuelo[]; cercana?: number } {
  const f = turf.feature(zona.geometria);
  const [minX, minY, maxX, maxY] = turf.bbox(f);
  const dentro = indiceMuestras.enCaja(minX, minY, maxX, maxY).filter(({ coordenadas: [x, y] }) =>
    x >= minX && x <= maxX && y >= minY && y <= maxY && turf.booleanPointInPolygon([x, y], f),
  );
  if (dentro.length) return { muestras: dentro };
  let mejor: { m: MuestraSuelo; d: number } | undefined;
  for (const m of indiceMuestras.cercanos(zona.centroide, DISTANCIA_MAXIMA_MUESTRA_M)) {
    const d = turf.distance(zona.centroide, m.coordenadas, { units: "kilometers" }) * 1000;
    if (!mejor || d < mejor.d) mejor = { m, d };
  }
  return mejor && mejor.d <= DISTANCIA_MAXIMA_MUESTRA_M ? { muestras: [mejor.m], cercana: mejor.d } : { muestras: [] };
}

/** Valor de suelo representativo de la zona ($/m²): mediana de sus manzanas. */
export function valorSueloZona(zona: Pick<Zona, "geometria" | "centroide">): number | undefined {
  const { muestras } = muestrasDeZona(zona);
  return muestras.length ? mediana(muestras.map((m) => m.valorM2)) : undefined;
}

let referencia: number[] | undefined;
const distribucion = () =>
  (referencia ??= zonasProvidencia
    .map(valorSueloZona)
    .filter((v): v is number => v !== undefined)
    .sort((a, b) => a - b));

const clp = (x: number) => `$${Math.round(x).toLocaleString("es-CL")}`;

export function evaluarCostoZona(perfil: Pick<Perfil, "presupuestoArriendoMensualCLP">, zona: Zona): ResultadoEvaluador {
  const { muestras, cercana } = muestrasDeZona(zona);
  const base = { zona: zona.id, dimension: "costo" as const, fuente: [FUENTE] };
  const evidencia: Evidencia[] = [];

  if (!muestras.length) {
    evidencia.push({ dato: "Valor de suelo", valor: "sin dato: la zona no tiene manzanas con Área Homogénea del SII", fuente: FUENTE });
    return { ...base, puntaje: 50, sinDato: true, evidencia: aligerarEvidencia(evidencia, base.fuente) };
  }

  const valor = mediana(muestras.map((m) => m.valorM2));
  const ahs = [...new Set(muestras.map((m) => m.ah))];
  // Suelo más barato que el resto de las zonas → más puntaje.
  const p = percentil(valor, distribucion());
  evidencia.push(
    {
      dato: "Valor fiscal de terreno (mediana de las manzanas de la zona)",
      valor: Math.round(valor),
      unidad: "$/m² (moneda 2.º sem. 2021)",
      fuente: FUENTE,
    },
    {
      dato: ahs.length > 1 ? "Áreas Homogéneas del SII en la zona" : "Área Homogénea del SII",
      valor: ahs
        .map((a) => `${a} (${clp(suelo.ahs[a].valorM2)}/m²)`)
        .slice(0, 6)
        .join(", "),
      fuente: FUENTE,
    },
    { dato: "Percentil de valor de suelo entre las zonas de Providencia", valor: p, fuente: FUENTE },
  );
  if (cercana !== undefined) {
    evidencia.push({
      dato: "Advertencia",
      valor: `Ninguna manzana censal cae dentro de la zona; se usó la más cercana, a ${Math.round(cercana)} m del centro.`,
      fuente: FUENTE,
    });
  }
  if (perfil.presupuestoArriendoMensualCLP) {
    evidencia.push({
      dato: "Presupuesto de arriendo",
      valor:
        "No se compara: el dato disponible es el valor fiscal del suelo, no el precio de arriendo. El puntaje solo dice si la zona es más cara o más barata que el resto de Providencia.",
      fuente: FUENTE,
    });
  }
  return { ...base, puntaje: 100 - p, evidencia: aligerarEvidencia(evidencia, base.fuente) };
}

/** Evaluador de Costo (valor de suelo del SII). Igual para todo giro: mide la zona. */
export const evaluarCostoSii: Evaluador = (perfil, zonas) => zonas.map((z) => evaluarCostoZona(perfil, z));
