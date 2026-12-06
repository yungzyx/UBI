import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import aglomeracionJson from "../../../data/competencia/aglomeracion.json";
import { osmUBI as localesJson } from "./datos-comunas";
import { catalogo, giroPorId } from "@/lib/normativa/giros";
import { zonasProvidencia } from "@/lib/normativa/grilla";
import { aligerarEvidencia } from "./evidencia-ligera";
import { percentil } from "./percentil";
import type { Evaluador, Evidencia, Fuente, Perfil, ResultadoEvaluador, Zona } from "@/lib/types";

// Evaluador de Competencia: cuántos locales del mismo rubro hay en la zona y su entorno, según OSM.
// El rubro solo elige qué locales contar; el cálculo es el mismo para todos. Si el giro del perfil no
// está en el catálogo (data/giros/catalogo.json), se cuentan los giros del catálogo que corresponden a
// las etiquetas OSM que eligió la IA (`perfil.factores.parametros.competencia.etiquetas`).

export interface LocalOsm {
  id: string;
  nombre: string | null;
  giros: string[];
  coordenadas: [number, number];
}

export const localesOsm = localesJson as unknown as {
  fuente: Fuente;
  conteo: Record<string, number>;
  locales: LocalOsm[];
};

const FUENTE_OSM = localesOsm.fuente;

/**
 * Efecto de tener locales del mismo giro cerca, definido por giro en data/competencia/aglomeracion.json.
 * "penaliza": cada competidor resta clientes. "favorece": el grupo atrae público (bienes de comparación,
 * polos gastronómicos o nocturnos).
 */
export type EfectoAglomeracion = "penaliza" | "favorece";

export const aglomeracion = aglomeracionJson as unknown as {
  nota: string;
  fuentes: Fuente[];
  efectoPorDefecto: EfectoAglomeracion;
  giros: Record<string, { efecto: EfectoAglomeracion; razon: string }>;
};

export function efectoAglomeracion(giro: string): { efecto: EfectoAglomeracion; razon?: string } {
  return aglomeracion.giros[giro] ?? { efecto: aglomeracion.efectoPorDefecto };
}

/** Entorno que cuenta como competencia directa: la zona más esta franja a su alrededor (~4 min a pie). */
export const RADIO_COMPETENCIA_M = 300;

/** Con menos locales que esto en toda la comuna, el dato de OSM es demasiado escaso para comparar zonas. */
export const MINIMO_LOCALES_COMUNA = 5;

const entornos = new Map<string, Feature<Polygon | MultiPolygon>>();
function entorno(zona: Pick<Zona, "id" | "geometria">): Feature<Polygon | MultiPolygon> {
  const clave = `${zona.id}:${RADIO_COMPETENCIA_M}`;
  let e = entornos.get(clave);
  if (!e) {
    e = turf.buffer(turf.feature(zona.geometria), RADIO_COMPETENCIA_M / 1000, { units: "kilometers", steps: 4 })!;
    entornos.set(clave, e);
  }
  return e;
}

/** Etiqueta OSM "clave=valor" → giros del catálogo que la usan. */
const girosPorEtiqueta = new Map<string, string[]>();
for (const g of catalogo.giros) for (const t of g.osm ?? []) girosPorEtiqueta.set(t, [...(girosPorEtiqueta.get(t) ?? []), g.id]);

type PerfilCompetencia = Pick<Perfil, "giro"> & Partial<Pick<Perfil, "factores" | "textoOriginal">>;

/**
 * Qué giros del catálogo cuentan como competencia: el giro del perfil si está en el catálogo; si no,
 * los que corresponden a las etiquetas OSM elegidas por la IA. Vacío si no hay con qué contar.
 */
export function girosCompetidores(perfil: PerfilCompetencia): string[] {
  if (giroPorId(perfil.giro)) return [perfil.giro];
  const etiquetas = perfil.factores?.parametros.competencia?.etiquetas ?? [];
  return [...new Set(etiquetas.flatMap((t) => girosPorEtiqueta.get(t) ?? []))].sort();
}

// Locales de cada combinación de giros, en el orden del archivo: se filtran una vez y no en cada zona.
const porGiros = new Map<string, LocalOsm[]>();
function localesDeGiros(giros: string[]): LocalOsm[] {
  const clave = giros.join(",");
  let lista = porGiros.get(clave);
  if (!lista) {
    lista = localesOsm.locales.filter((l) => l.giros.some((g) => giros.includes(g)));
    porGiros.set(clave, lista);
  }
  return lista;
}

/** Locales de los giros dentro del entorno de la zona. */
export function competidoresEnEntorno(giro: string | string[], zona: Pick<Zona, "id" | "geometria">): LocalOsm[] {
  const giros = Array.isArray(giro) ? giro : [giro];
  const area = entorno(zona);
  const [minX, minY, maxX, maxY] = turf.bbox(area);
  return localesDeGiros(giros).filter((l) => {
    const [x, y] = l.coordenadas;
    if (x < minX || x > maxX || y < minY || y > maxY) return false;
    return turf.booleanPointInPolygon(l.coordenadas, area);
  });
}

const areas = new WeakMap<Feature<Polygon | MultiPolygon>, number>();
function hectareas(f: Feature<Polygon | MultiPolygon>): number {
  let ha = areas.get(f);
  if (ha === undefined) {
    ha = turf.area(f) / 10_000;
    areas.set(f, ha);
  }
  return ha;
}

/** Densidad de competidores (locales/ha) en el entorno de la zona. */
function densidad(giro: string | string[], zona: Pick<Zona, "id" | "geometria">): number {
  return competidoresEnEntorno(giro, zona).length / hectareas(entorno(zona));
}

const referencia = new Map<string, number[]>();
function densidadesReferencia(giros: string[]): number[] {
  const clave = giros.join(",");
  let lista = referencia.get(clave);
  if (!lista) {
    lista = zonasProvidencia.map((z) => densidad(giros, z)).sort((a, b) => a - b);
    referencia.set(clave, lista);
  }
  return lista;
}

/** Locales de cualquiera de los giros en toda la comuna (un local con dos giros cuenta una vez). */
const localesEnComuna = (giros: string[]) =>
  giros.length === 1 ? (localesOsm.conteo[giros[0]] ?? 0) : localesOsm.locales.filter((l) => l.giros.some((g) => giros.includes(g))).length;

/** Lo que el usuario pidió con sus palabras sobre la competencia («poca competencia», «donde haya otros bares»). */
const PIDE_EVITAR = /\b(poca|sin|menos|baja|nada de)\s+competencia\b|\bevitar\s+(la\s+)?competencia\b|\blejos\s+de\s+(la\s+)?competencia\b/i;
const PIDE_AGRUPAR = /\b(donde|junto a|cerca de)\s+(haya\s+)?otr[oa]s\b/i;

/**
 * Efecto de la aglomeración para el perfil, en este orden:
 * 1. lo que el usuario pidió con sus palabras (si el sentido de la IA coincide), para que el ranking no contradiga su pedido;
 * 2. la tabla (con fuentes) si el giro está en ella;
 * 3. el sentido que eligió la IA ("agrupar" favorece, "evitar" penaliza);
 * 4. el efecto por defecto.
 */
export function efectoDelPerfil(perfil: PerfilCompetencia): { efecto: EfectoAglomeracion; razon?: string; origen: "usuario" | "tabla" | "ia" | "defecto" } {
  const sentidoIa = perfil.factores?.parametros.competencia?.sentido;
  const texto = perfil.textoOriginal ?? "";
  if (sentidoIa === "evitar" && PIDE_EVITAR.test(texto))
    return { efecto: "penaliza", razon: "Pediste poca competencia.", origen: "usuario" };
  if (sentidoIa === "agrupar" && PIDE_AGRUPAR.test(texto))
    return { efecto: "favorece", razon: "Pediste estar cerca de otros locales del rubro.", origen: "usuario" };
  // La tabla vale para el giro del perfil o, si no está en el catálogo, para los giros a los que
  // corresponden sus etiquetas OSM, siempre que todos tengan el mismo efecto en la tabla.
  const enTabla = [perfil.giro, ...girosCompetidores(perfil)].map((g) => aglomeracion.giros[g]);
  const tabla = enTabla[0] ?? (enTabla.length > 1 && enTabla.slice(1).every((t) => t && t.efecto === enTabla[1]!.efecto) ? enTabla[1] : undefined);
  if (tabla) return { ...tabla, origen: "tabla" };
  const sentido = perfil.factores?.parametros.competencia?.sentido;
  if (sentido === "agrupar") return { efecto: "favorece", razon: "La IA eligió «agrupar» para este negocio.", origen: "ia" };
  if (sentido === "evitar") return { efecto: "penaliza", origen: "ia" };
  return { efecto: aglomeracion.efectoPorDefecto, origen: "defecto" };
}

function distanciaM(a: [number, number], b: [number, number]): number {
  return turf.distance(a, b, { units: "kilometers" }) * 1000;
}

export function evaluarCompetenciaZona(perfil: PerfilCompetencia, zona: Zona): ResultadoEvaluador {
  const giro = perfil.giro;
  const giros = girosCompetidores(perfil);
  const nombreGiro = giros.map((g) => giroPorId(g)?.nombre ?? g).join(" o ") || giro;
  const base = { zona: zona.id, dimension: "competencia" as const, fuente: [FUENTE_OSM] };

  if (!giros.length) {
    return {
      ...base,
      puntaje: 50,
      sinDato: true,
      evidencia: [
        {
          dato: "Competencia",
          valor: `sin dato: «${giro}» no está en el catálogo de giros y las etiquetas OSM elegidas no corresponden a ninguno; puntaje neutro (50)`,
          fuente: FUENTE_OSM,
        },
      ],
    };
  }
  const enComuna = localesEnComuna(giros);

  const competidores = competidoresEnEntorno(giros, zona);
  const ha = hectareas(entorno(zona));
  const d = competidores.length / ha;
  const evidencia: Evidencia[] = [
    {
      dato: `Locales de «${nombreGiro}» en la zona y a menos de ${RADIO_COMPETENCIA_M} m`,
      valor: competidores.length,
      unidad: "locales",
      fuente: FUENTE_OSM,
    },
    { dato: "Densidad de competidores", valor: Number(d.toFixed(2)), unidad: "locales/ha", fuente: FUENTE_OSM },
    { dato: `Locales de «${nombreGiro}» en las comunas cargadas según OSM`, valor: enComuna, unidad: "locales", fuente: FUENTE_OSM },
  ];

  const cercanos = competidores
    .filter((l) => l.nombre)
    .map((l) => ({ l, m: distanciaM(zona.centroide, l.coordenadas) }))
    .sort((a, b) => a.m - b.m)
    .slice(0, 3);
  for (const { l, m } of cercanos) {
    evidencia.push({
      dato: "Competidor cercano",
      valor: `${l.nombre} (a ${Math.round(m / 10) * 10} m del centro de la zona)`,
      fuente: { ...FUENTE_OSM, url: `https://www.openstreetmap.org/${l.id}` },
    });
  }

  // Si OSM casi no registra el giro en la comuna, contar 0 competidores no dice nada: puntaje neutro.
  if (enComuna < MINIMO_LOCALES_COMUNA) {
    evidencia.push({
      dato: "Advertencia",
      valor: `OSM registra solo ${enComuna} locales de «${nombreGiro}» en las comunas cargadas: dato insuficiente para comparar zonas; puntaje neutro (50).`,
      fuente: FUENTE_OSM,
    });
    return { ...base, puntaje: 50, sinDato: true, evidencia: aligerarEvidencia(evidencia, base.fuente) };
  }

  // "penaliza": menos competidores que el resto de las zonas → más puntaje.
  // "favorece": más locales del giro alrededor → más puntaje (la zona es un polo del rubro).
  const { efecto, razon, origen } = efectoDelPerfil(perfil);
  const quien = origen === "usuario" ? "tu pedido" : "interpretación de UBI";
  const p = percentil(d, densidadesReferencia(giros));
  const puntaje = efecto === "favorece" ? p : 100 - p;
  evidencia.push(
    {
      dato: "Percentil de densidad de competidores entre las zonas de Providencia",
      valor: p,
      fuente: FUENTE_OSM,
    },
    {
      dato: "Efecto de la aglomeración para este giro",
      valor:
        efecto === "favorece"
          ? `favorece (${quien}): ${razon} Más locales del giro cerca suben el puntaje.`
          : `penaliza${razon ? ` (${quien}): ${razon}` : ":"} Cada competidor cercano resta clientes; menos locales cerca suben el puntaje.`,
      fuente: aglomeracion.fuentes[0],
    },
  );
  const fuente = [FUENTE_OSM, ...aglomeracion.fuentes];
  return { ...base, fuente, puntaje, evidencia: aligerarEvidencia(evidencia, fuente) };
}

/** Evaluador de Competencia (OpenStreetMap). Sirve para cualquier giro del catálogo con etiquetas OSM. */
export const evaluarCompetenciaOsm: Evaluador = (perfil, zonas) => zonas.map((z) => evaluarCompetenciaZona(perfil, z));
