import type {
  DimensionPonderada,
  Evaluador,
  Fuente,
  Perfil,
  ResultadoEvaluador,
  ResultadoNormativa,
  Zona,
} from "@/lib/types";

/**
 * Evaluadores mock: deterministas, cumplen `Evaluador` y marcan todo como dato de ejemplo.
 * Sirven para los tests del motor y como Plan B del demo mientras no estén los evaluadores
 * reales (UBIA-9). No usar sus cifras como datos reales.
 */

export const FUENTE_MOCK: Fuente = {
  nombre: "Evaluador mock UBI (dato de ejemplo)",
  detalle: "Puntaje sintético determinista para pruebas y Plan B",
  fecha: "2026-12-05",
};

const DATO_POR_DIMENSION: Record<DimensionPonderada, string> = {
  demanda: "Índice de demanda del público objetivo (dato de ejemplo)",
  competencia: "Índice de competencia cercana (dato de ejemplo)",
  costo: "Índice de costo de arriendo (dato de ejemplo)",
  accesibilidad: "Índice de accesibilidad (dato de ejemplo)",
};

export function crearEvaluadorMock(dimension: DimensionPonderada): Evaluador {
  return (perfil: Perfil, zonas: Zona[]): ResultadoEvaluador[] =>
    zonas.map((zona) => {
      const puntaje = 20 + (hash(`${dimension}|${perfil.giro}|${zona.id}`) % 81);
      return {
        zona: zona.id,
        dimension,
        puntaje,
        evidencia: [{ dato: DATO_POR_DIMENSION[dimension], valor: puntaje, unidad: "puntos", fuente: FUENTE_MOCK }],
        fuente: [FUENTE_MOCK],
      };
    });
}

export interface OpcionesNormativaMock {
  /** Resultado explícito por código de zona PRC; gana sobre los prefijos. */
  reglas?: Record<string, ResultadoNormativa["permitido"]>;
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
}: OpcionesNormativaMock = {}): Evaluador {
  return (perfil: Perfil, zonas: Zona[]): ResultadoNormativa[] =>
    zonas.map((zona) => {
      const codigo = zona.zonaPRC;
      const permitido: ResultadoNormativa["permitido"] =
        codigo === undefined ? "ambiguo" : (reglas[codigo] ?? !prefijosNoPermitidos.some((prefijo) => codigo.startsWith(prefijo)));
      const articulo = codigo ? `Ordenanza Local PRC, zona ${codigo} (dato de ejemplo)` : undefined;
      const fuente: Fuente = { ...FUENTE_MOCK, detalle: articulo ?? "Zona sin código PRC asignado" };
      const razon =
        permitido === true
          ? `El giro ${perfil.giro} está permitido en la zona ${codigo} (dato de ejemplo).`
          : permitido === false
            ? `El giro ${perfil.giro} no está permitido en la zona ${codigo} (dato de ejemplo).`
            : "No se pudo determinar si el giro está permitido: confirmar con la DOM (dato de ejemplo).";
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
  crearEvaluadorMock("demanda"),
  crearEvaluadorMock("competencia"),
  crearEvaluadorMock("costo"),
  crearEvaluadorMock("accesibilidad"),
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
