import type { Evaluador, Perfil, ResultadoNormativa, Zona } from "../types";
import type { TablaUsos } from "./esquema";
import { consultarRegla, nombreGiro, puntajeNormativa } from "./regla";
import { tablaUsos } from "./tabla";

const ETIQUETA = { true: "permitido", false: "prohibido", ambiguo: "ambiguo" } as const;

export function crearEvaluadorNormativa(tabla: TablaUsos) {
  const evaluar = (perfil: Perfil, zonas: Zona[]): ResultadoNormativa[] =>
    zonas.map((zona) => {
      const d = consultarRegla(tabla, zona.zonaPRC, perfil.giro);
      return {
        zona: zona.id,
        dimension: "normativa",
        puntaje: puntajeNormativa(d.permitido),
        permitido: d.permitido,
        razon: d.razon,
        ...(d.articulo ? { articulo: d.articulo } : {}),
        evidencia: [
          {
            dato: `Uso de suelo para ${nombreGiro(tabla, perfil.giro)} en zona PRC ${d.zonaPRC ?? "sin asignar"}`,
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

export const evaluarNormativa = crearEvaluadorNormativa(tablaUsos);
