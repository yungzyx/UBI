import * as turf from "@turf/turf";
import { elegirFinalistas, zonasEnRadio, type PerfilConUbicacion, type RankingMotor } from "@/lib/motor";
import { aplicarPreferencia } from "@/lib/motor/preferencia";
import { COMUNAS_PREDETERMINADAS, comunaDeZona, type ComunaUBI } from "@/lib/comunas";
import { FACTORES } from "@/lib/factores";
import type { ComparacionPreferencia, Perfil, ResultadoAnalisis, Zona, ZonaDescartada, ZonaRankeada } from "@/lib/types";
import type { ConfigDemo } from "./config";
import { deliberar, type ResultadoDeliberacion } from "./deliberacion";
import { explicar, type ResultadoExplicador } from "./explicador";
import { PreguntaAnalisis, revisarCoherencia } from "./coherencia";
import { BloqueoGuardian, guardian, type OrigenGuardian } from "./guardian";
import { interpretar, type ResultadoInterprete } from "./interprete";
import type { LLM } from "./llm";
import { preguntaDe } from "./seguridad";

export type AnalizarZonas = (
  perfil: Perfil,
  zonas: Zona[],
) => { top: ZonaRankeada[]; todas: ZonaRankeada[]; descartadas: ZonaDescartada[] };

export interface DependenciasAnalisis {
  llm: LLM | null;
  config?: ConfigDemo;
  obtenerZonas: () => Zona[] | Promise<Zona[]>;
  analizarZonas: AnalizarZonas;
}

export interface Analisis {
  resultado: ResultadoAnalisis;
  interprete: Omit<ResultadoInterprete, "perfil">;
  explicador: Omit<ResultadoExplicador, "explicacion">;
  deliberacion: { origen: NonNullable<ResultadoAnalisis["deliberacion"]>["origen"] | "sin-top"; problemas: string[] };
  guardian: OrigenGuardian;
}

/** Etapas del análisis, en orden, para mostrarlo en vivo (POST /api/analizar/stream). */
export type EventoEtapa =
  | { tipo: "perfil"; perfil: PerfilConUbicacion; zonasPorAnalizar: number; comunas: ComunaUBI[] }
  | { tipo: "motor"; ms: number; zonas: number }
  | { tipo: "ranking"; resultado: Omit<ResultadoAnalisis, "explicacion" | "deliberacion"> }
  /** El Explicador terminó antes que la Deliberación: el resultado ya se puede mostrar sin esperarla. */
  | { tipo: "explicacion"; resultado: ResultadoAnalisis };

export interface OpcionesAnalisis {
  /** Mensajes anteriores del usuario en la misma búsqueda (refinar), del más antiguo al más reciente. */
  historial?: string[];
  alEtapa?: (evento: EventoEtapa) => void;
}

export async function analizar(texto: string, deps: DependenciasAnalisis, opciones: OpcionesAnalisis = {}): Promise<Analisis> {
  const avisar = opciones.alEtapa ?? (() => {});
  // El Guardián (capa 2) corre en paralelo con el Intérprete: no suma latencia al camino feliz.
  const [{ perfil: interpretado, ...interprete }, guardia] = await Promise.all([
    interpretar(texto, { llm: deps.llm, config: deps.config, historial: opciones.historial }),
    guardian(texto, { llm: deps.llm, historial: opciones.historial }),
  ]);
  // Solo bloquea (o pregunta) un veredicto válido del LLM; si falló, decide el filtro de código (ya pasó).
  if (guardia.veredicto && guardia.veredicto.veredicto !== "permitir") {
    const pregunta = preguntaDe(guardia.veredicto.veredicto);
    if (pregunta) throw new PreguntaAnalisis(pregunta, "guardian", guardia.veredicto);
    throw new BloqueoGuardian(guardia.veredicto);
  }
  // Guardrail de entrada: cifras imposibles o comuna y lugar que no calzan nunca llegan al motor.
  const revision = revisarCoherencia(interpretado, texto);
  if (revision.pregunta) throw new PreguntaAnalisis(revision.pregunta, "coherencia");
  if (revision.ajustes.length > 0) console.warn("[analizar] coherencia:", revision.ajustes.join("; "));
  const { perfil, zonas } = acotarAlRadio(revision.perfil, await deps.obtenerZonas());
  avisar({ tipo: "perfil", perfil, zonasPorAnalizar: zonas.length, comunas: comunasDe(zonas) });
  // El motor es síncrono: sin esta pausa el perfil no sale del stream hasta que termina (unos segundos).
  if (opciones.alEtapa) await new Promise((r) => setTimeout(r, 0));

  const inicioMotor = Date.now();
  const bruto = deps.analizarZonas(perfil, zonas);
  avisar({ tipo: "motor", ms: Date.now() - inicioMotor, zonas: zonas.length });
  const { ranking, comparacion, zonasVisibles } = conPreferencia(perfil, zonas, bruto);
  const { top, todas, descartadas } = ranking;
  const parcial: Omit<ResultadoAnalisis, "explicacion" | "deliberacion"> = {
    perfil,
    zonas: zonasVisibles,
    top,
    todas,
    descartadas,
    finalistas: elegirFinalistas(todas, undefined, top),
    ...(comparacion ? { comparacion } : {}),
  };
  if (opciones.alEtapa) avisar({ tipo: "ranking", resultado: perfil.ubicacion ? parcial : sinExplicacion(recortarEvidencia({ ...parcial, explicacion: SIN_EXPLICACION })) });

  // Explicador y Deliberación corren en paralelo. Si el Explicador termina primero, el resultado se
  // avisa de inmediato (evento «explicacion») y la Deliberación llega después: no bloquea el mapa ni el top.
  let deliberacionLista = false;
  const promesaDelib = deliberar({ perfil, top, zonas: zonasVisibles }, { llm: deps.llm }).finally(() => {
    deliberacionLista = true;
  });
  promesaDelib.catch(() => {}); // si el Explicador falla primero, el rechazo no queda sin manejar
  const { explicacion, ...explicador } = await explicar({ perfil, top, descartadas, zonas: zonasVisibles }, { llm: deps.llm });
  const resultado: ResultadoAnalisis = { ...parcial, explicacion };
  if (opciones.alEtapa && !deliberacionLista) {
    avisar({ tipo: "explicacion", resultado: perfil.ubicacion ? resultado : recortarEvidencia(resultado) });
  }
  const delib = await promesaDelib;
  if (delib.deliberacion) resultado.deliberacion = delib.deliberacion;
  return {
    resultado: perfil.ubicacion ? resultado : recortarEvidencia(resultado),
    interprete,
    explicador,
    deliberacion: resumenDeliberacion(delib),
    guardian: guardia.origen,
  };
}

const SIN_EXPLICACION: ResultadoAnalisis["explicacion"] = { porZona: [] };

function sinExplicacion(r: ResultadoAnalisis): Omit<ResultadoAnalisis, "explicacion" | "deliberacion"> {
  const { explicacion: _explicacion, deliberacion: _deliberacion, ...resto } = r;
  return resto;
}

function comunasDe(zonas: Zona[]): ComunaUBI[] {
  return [...new Set(zonas.map((z) => comunaDeZona(z.id)))];
}

/**
 * Con ubicación, el ranking del radio tal cual. Sin ubicación se analizaron todas las comunas: la
 * comuna que nombra el usuario es su preferencia y manda en el top; si la mejor zona global queda
 * fuera, va la comparación. Solo viajan a la UI las zonas de las comunas visibles (más el top y la
 * mejor del motor): con 7 comunas, todas las geometrías no caben en una respuesta.
 */
export function conPreferencia(
  perfil: PerfilConUbicacion,
  zonas: Zona[],
  bruto: RankingMotor,
): { ranking: RankingMotor; comparacion?: ComparacionPreferencia; zonasVisibles: Zona[] } {
  if (perfil.ubicacion) return { ranking: bruto, zonasVisibles: zonas };
  const centros = new Map(zonas.map((z) => [z.id, z.centroide] as const));
  const { ranking, comparacion, comunasVisibles } = aplicarPreferencia(bruto, perfil.comuna, perfil.pesos, (id) =>
    centros.get(id),
  );
  const ids = new Set([...ranking.top.map((z) => z.zona), ...(comparacion ? [comparacion.motor.mejor.zona] : [])]);
  // De la comuna del motor solo viaja su mejor zona (por id): dos comunas completas no caben.
  const visibles = new Set(comunasVisibles.slice(0, 1));
  const zonasVisibles = zonas.filter((z) => ids.has(z.id) || visibles.has(comunaDeZona(z.id)));
  const enVista = new Set(zonasVisibles.map((z) => z.id));
  return {
    ranking: {
      top: ranking.top,
      todas: ranking.todas.filter((z) => enVista.has(z.zona)),
      descartadas: ranking.descartadas.filter((d) => enVista.has(d.zona)),
    },
    ...(comparacion ? { comparacion } : {}),
    zonasVisibles,
  };
}

function resumenDeliberacion(r: ResultadoDeliberacion): Analisis["deliberacion"] {
  return { origen: r.deliberacion?.origen ?? "sin-top", problemas: r.problemas };
}

/**
 * Sin ubicación se evalúa la comuna entera y la respuesta pasa de 8 MB (Vercel corta en ~4,5 MB).
 * `todas` y `descartadas` conservan el vector de puntajes (solo factores con peso) y el dictamen normativo de cada zona, pero la
 * evidencia completa queda solo en los `finalistas` (top incluido) y la descartada destacada. Las demás
 * llevan `normativa.evidencia: []`, `resultados: []`, el artículo en lugar de la razón completa y sin la
 * fuente (el mapa las pinta por `puntajeFinal` y la UI solo muestra el dictamen de las finalistas y la
 * descartada destacada, que sí viajan completos), y su geometría simplificada (~2 m, 5 decimales). Así
 * una comuna de miles de zonas (La Florida, Maipú) cabe bajo el límite; Las Condes sin recorte ya pesaba 4,6 MB.
 */
export function recortarEvidencia(resultado: ResultadoAnalisis): ResultadoAnalisis {
  const conservar = new Set([
    ...resultado.finalistas,
    ...(resultado.explicacion.descartadaDestacada ? [resultado.explicacion.descartadaDestacada.zona] : []),
  ]);
  // Una comuna de más de ~4.000 zonas (Maipú) pasaría de los 4,5 MB de Vercel: su geometría se simplifica más (~15 m, 4 decimales).
  const gruesa = resultado.zonas.length > ZONAS_GEOMETRIA_GRUESA;
  const sinEvidencia = <T extends { evidencia: unknown[] }>(r: T): T => ({ ...r, evidencia: [] });
  const compacta = (n: ZonaRankeada["normativa"]): ZonaRankeada["normativa"] => {
    const { articulo, ...resto } = sinEvidencia(n);
    // `razon` ya lleva el artículo: en una comuna enorme no se repite en `articulo`.
    return { ...(gruesa ? resto : { ...resto, articulo }), razon: articulo ?? n.razon.slice(0, 140), fuente: [] };
  };
  // Con 36 factores, los que no aplican (0) eran la mitad de la respuesta. Viajan solo los con peso; el
  // cliente los completa con `completarVectores` y todo lector usa `?? 0`.
  const conPeso = FACTORES.filter((f) => (resultado.perfil.pesos[f] ?? 0) > 0);
  const soloConPeso = (p: ZonaRankeada["puntajes"]): ZonaRankeada["puntajes"] =>
    Object.fromEntries(conPeso.map((f) => [f, p[f] ?? 0])) as ZonaRankeada["puntajes"];
  return {
    ...resultado,
    zonas: resultado.zonas.map((z) => {
      if (conservar.has(z.id)) return z;
      // En una comuna enorme tampoco viaja el nombre de las zonas que no son finalistas (~300 KB): el mapa las rotula por su comuna.
      const { nombre: _nombre, ...sinNombre } = z;
      return { ...(gruesa ? sinNombre : z), geometria: simplificar(z.geometria, gruesa) };
    }),
    todas: resultado.todas.map((z) =>
      conservar.has(z.zona) ? z : { ...z, puntajes: soloConPeso(z.puntajes), normativa: compacta(z.normativa), resultados: [] },
    ),
    descartadas: resultado.descartadas.map((d) =>
      conservar.has(d.zona) ? d : { ...d, puntajes: soloConPeso(d.puntajes), normativa: compacta(d.normativa) },
    ),
  };
}

const ZONAS_GEOMETRIA_GRUESA = 4000;

/** Geometría con ~2 m de tolerancia y 5 decimales (~1 m): basta para pintar el mapa y pesa la mitad. `gruesa`: ~15 m y 4 decimales. */
function simplificar(geometria: Zona["geometria"], gruesa = false): Zona["geometria"] {
  const factor = gruesa ? 1e4 : 1e5;
  const redondear = (c: unknown): unknown =>
    Array.isArray(c) ? (typeof c[0] === "number" ? c.map((x: number) => Math.round(x * factor) / factor) : c.map(redondear)) : c;
  let base: Zona["geometria"] = geometria;
  try {
    base = turf.simplify(turf.feature(geometria), { tolerance: gruesa ? 0.00015 : 0.00002, highQuality: false }).geometry;
  } catch {
    // un trozo muy chico puede quedar con menos de 4 puntos: se deja sin simplificar
  }
  return { ...base, coordinates: redondear(base.coordinates) } as Zona["geometria"];
}

/**
 * Zonas a analizar. Con ubicación: las del radio, de cualquier comuna cargada (un radio puede cruzar el
 * límite comunal; en las comunas con normativa inferida, Normativa lo rotula «dato de ejemplo»). Sin ubicación, o si ninguna zona cae en el radio: las comunas predeterminadas
 * (`COMUNAS_PREDETERMINADAS`) más la que nombre el usuario (`perfil.comuna`), que es su preferencia (ver `conPreferencia`).
 */
function acotarAlRadio(perfil: PerfilConUbicacion, zonas: Zona[]): { perfil: PerfilConUbicacion; zonas: Zona[] } {
  if (perfil.ubicacion) {
    const enRadio = zonasEnRadio(perfil, zonas);
    if (enRadio.length > 0) return { perfil, zonas: enRadio };
    console.warn(`[analizar] sin zonas a ${perfil.ubicacion.radioM} m de ${perfil.ubicacion.referencia}: se ignora la ubicación`);
  }
  const sinUbicacion = { ...perfil };
  delete sinUbicacion.ubicacion;
  // Sin lugar: las comunas predeterminadas más la que nombre el usuario (analizar las 34 tardaría ~1 minuto).
  const comunas = new Set<ComunaUBI>([...COMUNAS_PREDETERMINADAS, ...(perfil.comuna ? [perfil.comuna] : [])]);
  return { perfil: sinUbicacion, zonas: zonas.filter((z) => comunas.has(comunaDeZona(z.id))) };
}
