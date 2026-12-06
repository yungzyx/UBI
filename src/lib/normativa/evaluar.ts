import type { Evaluador, Perfil, ResultadoNormativa, Zona } from "../types";
import type { TablaUsos } from "./esquema";
import { consultarRegla, DERIVAR_DOM, nombreGiro, puntajeNormativa, type Dictamen } from "./regla";
import { comunaDeZona } from "../comunas";
import { tablasUsos } from "./tabla";

const ETIQUETA = { true: "permitido", false: "prohibido", ambiguo: "ambiguo" } as const;

/** El negocio no calza con ninguna fila de la tabla de usos: no se puede afirmar nada, se deriva a la DOM. */
function sinFila(tabla: TablaUsos, zonaPRC: string | undefined, descripcion: string): Dictamen {
  const marca = tabla.datoDeEjemplo ? " (dato de ejemplo)" : "";
  return {
    permitido: "ambiguo",
    razon: `La tabla de usos del PRC no tiene una fila que calce con «${descripcion}», así que no se puede verificar el uso de suelo. ${DERIVAR_DOM}${marca}`,
    ...(zonaPRC?.trim() ? { zonaPRC: zonaPRC.trim() } : {}),
    fuente: tabla.fuente,
  };
}

export function crearEvaluadorNormativa(tabla: TablaUsos) {
  const evaluar = (perfil: Perfil, zonas: Zona[]): ResultadoNormativa[] =>
    zonas.map((zona) => {
      const giro = perfil.factores?.giroNormativa;
      const d = giro ? consultarRegla(tabla, zona.zonaPRC, giro) : sinFila(tabla, zona.zonaPRC, perfil.descripcionGiro);
      return {
        zona: zona.id,
        dimension: "normativa",
        puntaje: puntajeNormativa(d.permitido),
        permitido: d.permitido,
        razon: d.razon,
        ...(d.articulo ? { articulo: d.articulo } : {}),
        evidencia: [
          {
            dato: `Uso de suelo para ${giro ? nombreGiro(tabla, giro) : perfil.descripcionGiro} en zona PRC ${d.zonaPRC ?? "sin asignar"}`,
            valor: ETIQUETA[String(d.permitido) as keyof typeof ETIQUETA],
            fuente: d.fuente,
          },
          { dato: "Razón normativa", valor: d.razon, fuente: d.fuente },
        ],
        fuente: [d.fuente],
      };
    });
  return evaluar satisfies Evaluador;
}

const evaluadoresPorComuna = Object.fromEntries(
  Object.entries(tablasUsos).map(([comuna, tabla]) => [comuna, crearEvaluadorNormativa(tabla)]),
) as Record<keyof typeof tablasUsos, ReturnType<typeof crearEvaluadorNormativa>>;

/**
 * Evaluador de normativa del motor: cada zona se juzga con la tabla de usos del PRC de su comuna
 * (la comuna sale del id de la zona). Devuelve los resultados en el orden de `zonas`.
 */
export const evaluarNormativa = ((perfil: Perfil, zonas: Zona[]): ResultadoNormativa[] => {
  const porId = new Map<string, ResultadoNormativa>();
  const grupos = new Map<keyof typeof tablasUsos, Zona[]>();
  for (const z of zonas) {
    const c = comunaDeZona(z.id);
    grupos.set(c, [...(grupos.get(c) ?? []), z]);
  }
  for (const [c, zs] of grupos) for (const r of evaluadoresPorComuna[c](perfil, zs)) porId.set(r.zona, r);
  return zonas.map((z) => porId.get(z.id)!);
}) satisfies Evaluador;
