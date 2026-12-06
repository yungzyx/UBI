import type { PerfilConUbicacion } from "@/lib/motor";
import type { ResultadoAnalisis } from "@/lib/types";
import { factoresElegidos, formatearNumero } from "./formato";
import estilos from "./FranjaImpacto.module.css";

export interface CifrasImpacto {
  analizadas: number;
  descartadas: number;
  ambiguas: number;
  factores: number;
  fuentes: number;
}

/** Cifras de la franja de impacto. Todas salen del ResultadoAnalisis, ninguna se escribe a mano. */
export function cifrasImpacto(resultado: ResultadoAnalisis): CifrasImpacto {
  const zonas = [...resultado.todas, ...resultado.descartadas];
  const fuentes = new Set<string>();
  const resultados = [
    ...resultado.todas.flatMap((z) => [z.normativa, ...z.resultados]),
    ...resultado.descartadas.map((z) => z.normativa),
  ];
  for (const r of resultados) {
    for (const f of r.fuente) fuentes.add(f.nombre);
    for (const e of r.evidencia) fuentes.add(e.fuente.nombre);
  }
  return {
    analizadas: zonas.length,
    descartadas: resultado.descartadas.filter((z) => z.normativa.permitido === false).length,
    ambiguas: resultado.todas.filter((z) => z.normativa.permitido === "ambiguo").length,
    factores: factoresElegidos(resultado.perfil.pesos).length,
    fuentes: fuentes.size,
  };
}

export function FranjaImpacto({ resultado }: { resultado: ResultadoAnalisis }) {
  const c = cifrasImpacto(resultado);
  const ubicacion = (resultado.perfil as PerfilConUbicacion).ubicacion;
  const items = [
    {
      valor: c.analizadas,
      etiqueta: ubicacion
        ? `zonas analizadas a ${formatearNumero(ubicacion.radioM)} m de ${ubicacion.referencia}`
        : "zonas analizadas en Providencia",
    },
    { valor: c.descartadas, etiqueta: "descartadas por el Plan Regulador", tono: estilos.rojo },
    { valor: c.ambiguas, etiqueta: "a consultar con la DOM", tono: estilos.ambar },
    { valor: c.factores, etiqueta: "factores ponderados" },
    { valor: c.fuentes, etiqueta: "fuentes cruzadas" },
  ];
  return (
    <section className={estilos.franja} aria-label="Resumen del análisis">
      <ul className={estilos.lista}>
        {items.map((item) => (
          <li key={item.etiqueta} className={estilos.item}>
            <strong className={`${estilos.valor} ${item.tono ?? ""}`}>{formatearNumero(item.valor)}</strong>
            <span className={estilos.etiqueta}>{item.etiqueta}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
