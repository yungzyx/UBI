import { elegirFinalistas, zonasEnRadio, type PerfilConUbicacion } from "@/lib/motor";
import { COMUNA_POR_DEFECTO, comunaDeZona } from "@/lib/comunas";
import type { Perfil, ResultadoAnalisis, Zona, ZonaDescartada, ZonaRankeada } from "@/lib/types";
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

export async function analizar(texto: string, deps: DependenciasAnalisis): Promise<Analisis> {
  // El Guardián (capa 2) corre en paralelo con el Intérprete: no suma latencia al camino feliz.
  const [{ perfil: interpretado, ...interprete }, guardia] = await Promise.all([
    interpretar(texto, { llm: deps.llm, config: deps.config }),
    guardian(texto, { llm: deps.llm }),
  ]);
  // Solo bloquea un veredicto válido del LLM; si falló, decide el filtro de código (ya pasó).
  if (guardia.veredicto && guardia.veredicto.veredicto !== "permitir") throw new BloqueoGuardian(guardia.veredicto);
  const { perfil, zonas } = acotarAlRadio(interpretado, await deps.obtenerZonas());
  const { top, todas, descartadas } = deps.analizarZonas(perfil, zonas);
  const [{ explicacion, ...explicador }, delib] = await Promise.all([
    explicar({ perfil, top, descartadas, zonas }, { llm: deps.llm }),
    deliberar({ perfil, top, zonas }, { llm: deps.llm }),
  ]);
  const resultado: ResultadoAnalisis = { perfil, zonas, top, todas, descartadas, finalistas: elegirFinalistas(todas), explicacion };
  if (delib.deliberacion) resultado.deliberacion = delib.deliberacion;
  return {
    resultado: perfil.ubicacion ? resultado : recortarEvidencia(resultado),
    interprete,
    explicador,
    deliberacion: resumenDeliberacion(delib),
    guardian: guardia.origen,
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
    descartadas: resultado.descartadas.map((d) =>
      conservar.has(d.zona) ? d : { ...d, normativa: sinEvidencia(d.normativa) },
    ),
  };
}

/**
 * Zonas a analizar. Con ubicación: las del radio, de cualquier comuna cargada (un radio puede cruzar el
 * límite comunal). Sin ubicación, o si ninguna zona cae en el radio: todas las de la comuna que nombra
 * el usuario, o las de la comuna por defecto (Providencia).
 */
function acotarAlRadio(perfil: PerfilConUbicacion, zonas: Zona[]): { perfil: PerfilConUbicacion; zonas: Zona[] } {
  if (perfil.ubicacion) {
    const enRadio = zonasEnRadio(perfil, zonas);
    if (enRadio.length > 0) return { perfil, zonas: enRadio };
    console.warn(`[analizar] sin zonas a ${perfil.ubicacion.radioM} m de ${perfil.ubicacion.referencia}: se ignora la ubicación`);
  }
  const sinUbicacion = { ...perfil };
  delete sinUbicacion.ubicacion;
  const comuna = perfil.comuna ?? COMUNA_POR_DEFECTO;
  const deLaComuna = zonas.filter((z) => comunaDeZona(z.id) === comuna);
  return { perfil: sinUbicacion, zonas: deLaComuna.length > 0 ? deLaComuna : zonas };
}
