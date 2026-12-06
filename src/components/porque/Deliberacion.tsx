"use client";

import type { Deliberacion as DatosDeliberacion, Dimension, Perfil, Postura } from "@/lib/types";
import { ListaFuentes } from "./ListaFuentes";
import { ETIQUETA_DIMENSION, formatearPorcentaje } from "./formato";
import estilos from "./Deliberacion.module.css";

const POSTURA: Record<Postura, { etiqueta: string; icono: string }> = {
  a_favor: { etiqueta: "A favor", icono: "▲" },
  en_contra: { etiqueta: "En contra", icono: "▼" },
  neutral: { etiqueta: "Neutral", icono: "●" },
};

function pesoDe(perfil: Perfil, departamento: Dimension): string | null {
  if (departamento === "normativa") return "veto";
  const peso = perfil.pesos[departamento];
  return peso > 0 ? `peso ${formatearPorcentaje(peso)}` : null;
}

export interface DeliberacionZonaProps {
  deliberacion: DatosDeliberacion;
  perfil: Perfil;
  zona: string;
  nombreGanadora: string;
  onSeleccionar: (zona: string) => void;
}

/** Debate de los departamentos sobre una zona del top. Postura, números y orden vienen del código. */
export function DeliberacionZona({ deliberacion, perfil, zona, nombreGanadora, onSeleccionar }: DeliberacionZonaProps) {
  const intervenciones = deliberacion.intervenciones.filter((i) => i.zona === zona);
  if (intervenciones.length === 0) return null;
  const { resumen } = deliberacion;
  const esGanadora = resumen.zonaGanadora === zona;

  return (
    <section className={estilos.deliberacion} aria-labelledby="titulo-deliberacion">
      <header className={estilos.cabecera}>
        <h3 id="titulo-deliberacion" className={estilos.titulo}>
          Los departamentos deliberan
        </h3>
        {deliberacion.origen !== "llm" ? (
          <span className={estilos.origen} title="Parte del texto viene de una plantilla porque el asistente de IA no respondió a tiempo">
            {deliberacion.origen === "plantilla" ? "texto de plantilla" : "parte con plantilla"}
          </span>
        ) : null}
      </header>
      <p className={estilos.nota}>
        Cada departamento defiende su factor con su evidencia. La postura, los números y el orden los fija el código; el
        debate no los cambia.
      </p>

      {/* key: la secuencia de entrada se repite al cambiar de zona */}
      <ol className={estilos.lista} key={zona}>
        {intervenciones.map((intervencion, i) => {
          const postura = POSTURA[intervencion.postura];
          const peso = pesoDe(perfil, intervencion.departamento);
          return (
            <li
              key={`${intervencion.departamento}-${i}`}
              className={`${estilos.tarjeta} ${estilos[intervencion.postura]}`}
              style={{ animationDelay: `${i * 140}ms` }}
            >
              <div className={estilos.tarjetaCabecera}>
                <span className={estilos.departamento}>
                  {ETIQUETA_DIMENSION[intervencion.departamento]}
                  {peso ? <span className={estilos.peso}>{peso}</span> : null}
                </span>
                <span className={estilos.postura}>
                  <span aria-hidden>{postura.icono}</span> {postura.etiqueta}
                </span>
              </div>
              <p className={estilos.texto}>{intervencion.texto}</p>
              {intervencion.citas.length > 0 ? (
                <details className={estilos.citas}>
                  <summary>Fuentes ({intervencion.citas.length})</summary>
                  <ListaFuentes fuentes={intervencion.citas} titulo="Citas" />
                </details>
              ) : null}
            </li>
          );
        })}
      </ol>

      <div
        className={estilos.moderador}
        style={{ animationDelay: `${intervenciones.length * 140}ms` }}
        key={`moderador-${zona}`}
      >
        <p className={estilos.moderadorTitulo}>
          Moderador · por qué gana la #1{esGanadora ? "" : `: ${nombreGanadora}`}
        </p>
        <p className={estilos.texto}>{resumen.texto}</p>
        {resumen.citas.length > 0 ? <ListaFuentes fuentes={resumen.citas} titulo="Citas" /> : null}
        {esGanadora ? null : (
          <button type="button" className={estilos.irGanadora} onClick={() => onSeleccionar(resumen.zonaGanadora)}>
            Ver la #1
          </button>
        )}
      </div>
    </section>
  );
}
