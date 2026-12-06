import type { PerfilConUbicacion } from "@/lib/motor";
import type { ResultadoAnalisis } from "@/lib/types";
import { COMUNA_POR_DEFECTO, COMUNAS_UBI, comunaDeZona, type ComunaUBI } from "@/lib/comunas";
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

/** Sin comuna nombrada se analizan todas y la UI muestra la de la #1 (la de las zonas que llegan con geometría). */
function comunaMostrada(resultado: ResultadoAnalisis): ComunaUBI {
  const primera = resultado.top[0]?.zona ?? resultado.zonas[0]?.id;
  return primera ? comunaDeZona(primera) : COMUNA_POR_DEFECTO;
}

export function FranjaImpacto({ resultado }: { resultado: ResultadoAnalisis }) {
  const c = cifrasImpacto(resultado);
  const { ubicacion, comuna } = resultado.perfil as PerfilConUbicacion;
  const alcance = ubicacion
    ? `a ${formatearNumero(ubicacion.radioM)} m de ${ubicacion.referencia}`
    : `en ${COMUNAS_UBI[comuna ?? comunaMostrada(resultado)].nombre}`;
  const items = [
    { valor: c.analizadas, etiqueta: "zonas", detalle: `zonas analizadas ${alcance}` },
    { valor: c.descartadas, etiqueta: "descartadas", detalle: "descartadas por el Plan Regulador", tono: estilos.rojo },
    { valor: c.ambiguas, etiqueta: "a la DOM", detalle: "normativa ambigua: consultar con la DOM", tono: estilos.ambar },
    { valor: c.factores, etiqueta: "factores", detalle: "factores ponderados" },
    { valor: c.fuentes, etiqueta: "fuentes", detalle: "fuentes de datos cruzadas" },
  ];
  return (
    <section className={estilos.franja} aria-label="Resumen del análisis">
      <ul className={estilos.lista}>
        {items.map((item) => (
          <li key={item.etiqueta} className={estilos.item} title={item.detalle}>
            <strong className={`${estilos.valor} ${item.tono ?? ""}`}>{formatearNumero(item.valor)}</strong>
            <span className={estilos.etiqueta}>{item.etiqueta}</span>
          </li>
        ))}
      </ul>
      <p className={estilos.alcance}>{alcance}</p>
    </section>
  );
}
