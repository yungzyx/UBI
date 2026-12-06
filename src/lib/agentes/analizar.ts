import { elegirFinalistas, zonasEnRadio, type PerfilConUbicacion, type RankingMotor } from "@/lib/motor";
import { aplicarPreferencia } from "@/lib/motor/preferencia";
import { comunaDeZona, type ComunaUBI } from "@/lib/comunas";
import type { ComparacionPreferencia, Perfil, ResultadoAnalisis, Zona, ZonaDescartada, ZonaRankeada } from "@/lib/types";
import type { ConfigDemo } from "./config";
import { deliberar, type ResultadoDeliberacion } from "./deliberacion";
import { explicar, type ResultadoExplicador } from "./explicador";
import { BloqueoGuardian, guardian, type OrigenGuardian } from "./guardian";
import { interpretar, type ResultadoInterprete } from "./interprete";
import type { LLM } from "./llm";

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
  | { tipo: "ranking"; resultado: Omit<ResultadoAnalisis, "explicacion" | "deliberacion"> };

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
    guardian(texto, { llm: deps.llm }),
  ]);
  // Solo bloquea un veredicto válido del LLM; si falló, decide el filtro de código (ya pasó).
  if (guardia.veredicto && guardia.veredicto.veredicto !== "permitir") throw new BloqueoGuardian(guardia.veredicto);
  const { perfil, zonas } = acotarAlRadio(interpretado, await deps.obtenerZonas());
  avisar({ tipo: "perfil", perfil, zonasPorAnalizar: zonas.length, comunas: comunasDe(zonas) });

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
    finalistas: elegirFinalistas(todas),
    ...(comparacion ? { comparacion } : {}),
  };
  if (opciones.alEtapa) avisar({ tipo: "ranking", resultado: perfil.ubicacion ? parcial : sinExplicacion(recortarEvidencia({ ...parcial, explicacion: SIN_EXPLICACION })) });

  const [{ explicacion, ...explicador }, delib] = await Promise.all([
    explicar({ perfil, top, descartadas, zonas: zonasVisibles }, { llm: deps.llm }),
    deliberar({ perfil, top, zonas: zonasVisibles }, { llm: deps.llm }),
  ]);
  const resultado: ResultadoAnalisis = { ...parcial, explicacion };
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
  const { ranking, comparacion, comunasVisibles } = aplicarPreferencia(bruto, perfil.comuna, perfil.pesos);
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
 * `todas` y `descartadas` conservan el vector de puntajes y el dictamen normativo (razón, artículo y
 * fuente) de cada zona, pero la evidencia completa queda solo en los `finalistas` (top incluido) y
 * la descartada destacada. Las demás llevan `normativa.evidencia: []` y `resultados: []` (sus
 * puntajes siguen en `puntajes`).
 */
export function recortarEvidencia(resultado: ResultadoAnalisis): ResultadoAnalisis {
  const conservar = new Set([
    ...resultado.finalistas,
    ...(resultado.explicacion.descartadaDestacada ? [resultado.explicacion.descartadaDestacada.zona] : []),
  ]);
  const sinEvidencia = <T extends { evidencia: unknown[] }>(r: T): T => ({ ...r, evidencia: [] });
  return {
    ...resultado,
    todas: resultado.todas.map((z) =>
      conservar.has(z.zona)
        ? z
        : { ...z, normativa: sinEvidencia(z.normativa), resultados: [] },
    ),
    // Las descartadas que no se destacan tampoco llevan su fuente: es la misma del PRC que ya viaja en `todas`.
    descartadas: resultado.descartadas.map((d) =>
      conservar.has(d.zona) ? d : { ...d, normativa: { ...sinEvidencia(d.normativa), fuente: [] } },
    ),
  };
}

/**
 * Zonas a analizar. Con ubicación: las del radio, de cualquier comuna cargada (un radio puede cruzar el
 * límite comunal). Sin ubicación, o si ninguna zona cae en el radio: todas las comunas cargadas; la
 * comuna que nombre el usuario (`perfil.comuna`) es su preferencia (ver `conPreferencia`).
 */
function acotarAlRadio(perfil: PerfilConUbicacion, zonas: Zona[]): { perfil: PerfilConUbicacion; zonas: Zona[] } {
  if (perfil.ubicacion) {
    const enRadio = zonasEnRadio(perfil, zonas);
    if (enRadio.length > 0) return { perfil, zonas: enRadio };
    console.warn(`[analizar] sin zonas a ${perfil.ubicacion.radioM} m de ${perfil.ubicacion.referencia}: se ignora la ubicación`);
  }
  const sinUbicacion = { ...perfil };
  delete sinUbicacion.ubicacion;
  return { perfil: sinUbicacion, zonas };
}
