import type {
  FactorId,
  Evaluador,
  Fuente,
  Perfil,
  ResultadoEvaluador,
  ResultadoNormativa,
  Zona,
} from "@/lib/types";
import { ETIQUETA_FACTOR, FACTORES } from "@/lib/factores";
import type { EvaluadorNormativa } from "./registro";

/**
 * Evaluadores mock: deterministas, cumplen `Evaluador` y marcan todo como dato de ejemplo.
 * Sirven para los tests del motor y como Plan B del demo mientras no estén los evaluadores
 * reales. No usar sus cifras como datos reales.
 */

export const FUENTE_MOCK: Fuente = {
  nombre: "Evaluador mock UBI (dato de ejemplo)",
  detalle: "Puntaje sintético determinista para pruebas y Plan B",
  fecha: "2026-12-05",
};

const DATO_POR_DIMENSION: Record<FactorId, string> = {
  ...(Object.fromEntries(FACTORES.map((f) => [f, `Índice de «${ETIQUETA_FACTOR[f]}» (dato de ejemplo)`])) as Record<FactorId, string>),
  demanda: "Índice de demanda del público objetivo (dato de ejemplo)",
  competencia: "Índice de competencia cercana (dato de ejemplo)",
  atractores: "Índice de atractores cercanos (dato de ejemplo)",
  costo: "Índice de costo de arriendo (dato de ejemplo)",
  acceso_metro: "Índice de acceso en Metro (dato de ejemplo)",
  acceso_buses: "Índice de acceso en bus (dato de ejemplo)",
  acceso_vehicular: "Índice de acceso en auto (dato de ejemplo)",
};

/**
 * Evaluador mock de una dimensión ponderada. `puntajes` fija el puntaje por id de zona
 * (fixtures de tests); las zonas sin puntaje fijo reciben uno sintético determinista.
 */
export function crearEvaluadorMock(
  dimension: FactorId,
  puntajes: Record<string, number> = {},
): Evaluador {
  return (perfil: Perfil, zonas: Zona[]): ResultadoEvaluador[] =>
    zonas.map((zona) => {
      const puntaje = puntajes[zona.id] ?? 20 + (hash(`${dimension}|${perfil.giro}|${zona.id}`) % 81);
      return {
        zona: zona.id,
        dimension,
        puntaje,
        evidencia: [{ dato: DATO_POR_DIMENSION[dimension], valor: puntaje, unidad: "puntos", fuente: FUENTE_MOCK }],
        fuente: [FUENTE_MOCK],
      };
    });
}

export interface ReglaNormativaMock {
  permitido: ResultadoNormativa["permitido"];
  razon?: string;
  articulo?: string;
  fuente?: Fuente;
}

export interface OpcionesNormativaMock {
  /**
   * Resultado explícito por código de zona PRC; gana sobre los prefijos. Puede ser solo
   * `permitido` o una regla con razón, artículo y fuente propios (fixtures de tests).
   */
  reglas?: Record<string, ResultadoNormativa["permitido"] | ReglaNormativaMock>;
  /** Prefijos de zona PRC donde el giro no se permite. Por defecto ["ZR"] (residencial exclusiva). */
  prefijosNoPermitidos?: string[];
}

/**
 * Normativa mock por código de zona PRC, sin comuna ni giro fijos. Sin regla explícita:
 * las zonas con un prefijo no permitido descartan el giro, el resto lo permite, y una zona
 * sin zonaPRC queda "ambiguo".
 */
export function crearEvaluadorNormativaMock({
  reglas = {},
  prefijosNoPermitidos = ["ZR"],
}: OpcionesNormativaMock = {}): EvaluadorNormativa {
  return (perfil: Perfil, zonas: Zona[]): ResultadoNormativa[] =>
    zonas.map((zona) => {
      const codigo = zona.zonaPRC;
      const regla = codigo === undefined ? undefined : reglas[codigo];
      const explicita = typeof regla === "object" ? regla : undefined;
      const permitido: ResultadoNormativa["permitido"] =
        codigo === undefined
          ? "ambiguo"
          : typeof regla === "object"
            ? regla.permitido
            : (regla ?? !prefijosNoPermitidos.some((prefijo) => codigo.startsWith(prefijo)));
      const articulo = explicita
        ? explicita.articulo
        : codigo
          ? `Ordenanza Local PRC, zona ${codigo} (dato de ejemplo)`
          : undefined;
      const fuente: Fuente = explicita?.fuente ?? {
        ...FUENTE_MOCK,
        detalle: articulo ?? (codigo ? `Zona PRC ${codigo}` : "Zona sin código PRC asignado"),
      };
      const razon =
        explicita?.razon ??
        (permitido === true
          ? `El giro ${perfil.giro} está permitido en la zona ${codigo} (dato de ejemplo).`
          : permitido === false
            ? `El giro ${perfil.giro} no está permitido en la zona ${codigo} (dato de ejemplo).`
            : "No se pudo determinar si el giro está permitido: confirmar con la DOM (dato de ejemplo).");
      return {
        zona: zona.id,
        dimension: "normativa",
        puntaje: permitido === true ? 100 : permitido === false ? 0 : 50,
        evidencia: [{ dato: "Uso de suelo en la zona PRC", valor: codigo ?? "sin zona PRC", fuente }],
        fuente: [fuente],
        permitido,
        razon,
        ...(articulo ? { articulo } : {}),
      };
    });
}

export const evaluadoresMock: Evaluador[] = [
  crearEvaluadorNormativaMock(),
  ...FACTORES.map((f) => crearEvaluadorMock(f)),
];

export function evaluarConMocks(perfil: Perfil, zonas: Zona[]): ResultadoEvaluador[] {
  return evaluadoresMock.flatMap((evaluar) => evaluar(perfil, zonas));
}

function hash(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
