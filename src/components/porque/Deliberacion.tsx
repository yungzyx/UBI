"use client";

import type { Deliberacion as DatosDeliberacion, Dimension, Perfil, Postura } from "@/lib/types";
import type { NombreIcono } from "@/components/ui/Icono";
import { fuenteCorta } from "./EvidenciaEvaluador";
import { ListaFuentes } from "./ListaFuentes";
import { ETIQUETA_DIMENSION, formatearPorcentaje } from "./formato";
import estilos from "./Deliberacion.module.css";
import { Icono } from "@/components/ui/Icono";

const POSTURA: Record<Postura, { etiqueta: string; icono: NombreIcono }> = {
  a_favor: { etiqueta: "A favor", icono: "aFavor" },
  en_contra: { etiqueta: "En contra", icono: "enContra" },
  neutral: { etiqueta: "Neutral", icono: "neutral" },
};

const MAX_PALABRAS = 30;
/** En el debate cada tarjeta muestra menos: el resto se lee al abrirla. */
export const MAX_PALABRAS_DEBATE = 15;

// Fin de oración: punto seguido de mayúscula, salvo abreviaturas («Art. 6.2.14», «Dr. Manuel»).
const FIN_ORACION = /(?<!\b(?:Art|Arts|N|Nº|núm|Av|Sr|Sra|Dr|Dra|Gral|Pdte|etc)\.)(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡«])/;

/** Primera oración (máx. ~30 palabras) y el resto, para leer el debate de un vistazo. */
export function partirArgumento(texto: string, maxPalabras = MAX_PALABRAS): { primera: string; resto: string } {
  const [primeraOracion = texto, ...demas] = texto.trim().split(FIN_ORACION);
  const palabras = primeraOracion.split(/\s+/);
  let corte = maxPalabras;
  // No separa una cifra de su unidad («190 m»).
  while (corte < palabras.length && /\d$/.test(palabras[corte - 1]!)) corte++;
  if (palabras.length <= corte) return { primera: primeraOracion, resto: demas.join(" ") };
  return {
    primera: `${palabras.slice(0, corte).join(" ").replace(/[,;:]$/, "")}…`,
    resto: [`…${palabras.slice(corte).join(" ")}`, ...demas].join(" "),
  };
}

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
  const moderador = partirArgumento(resumen.texto, MAX_PALABRAS_DEBATE + 10);

  return (
    <section className={estilos.deliberacion} aria-labelledby="titulo-deliberacion">
      <header className={estilos.cabecera}>
        <h3 id="titulo-deliberacion" className="solo-lectores">
          Los departamentos deliberan
        </h3>
        <p className={estilos.nota}>Las cifras y la postura las fija el código.</p>
        {deliberacion.origen !== "llm" ? (
          <span className={estilos.origen} title="Parte del texto viene de una plantilla porque el asistente de IA no respondió a tiempo">
            {deliberacion.origen === "plantilla" ? "texto de plantilla" : "parte con plantilla"}
          </span>
        ) : null}
      </header>

      {/* key: la secuencia de entrada se repite al cambiar de zona */}
      <ol className={estilos.lista} key={zona}>
        {intervenciones.map((intervencion, i) => {
          const postura = POSTURA[intervencion.postura];
          const peso = pesoDe(perfil, intervencion.departamento);
          const argumento = partirArgumento(intervencion.texto, MAX_PALABRAS_DEBATE);
          return (
            <li
              key={`${intervencion.departamento}-${i}`}
              className={`${estilos.tarjeta} ${estilos[intervencion.postura]}`}
              style={{ animationDelay: `${i * 140}ms` }}
            >
              {/* Cerrada: departamento, postura y el inicio del argumento. Abierta: el resto, el peso y las citas. */}
              <details className={estilos.intervencion}>
                <summary>
                  <span className={estilos.posturaIcono} title={postura.etiqueta} aria-hidden>
                    <Icono nombre={postura.icono} />
                  </span>
                  <span className={estilos.cuerpo}>
                    <span className={estilos.departamento}>
                      {ETIQUETA_DIMENSION[intervencion.departamento]}
                      <span className={estilos.postura}>{postura.etiqueta}</span>
                    </span>
                    <span className={estilos.texto}>{argumento.primera}</span>
                  </span>
                </summary>
                <div className={estilos.abierto}>
                  {argumento.resto ? <p className={estilos.texto}>{argumento.resto}</p> : null}
                  {peso || intervencion.citas[0] ? (
                    <p className={estilos.peso}>
                      {[peso, intervencion.citas[0] ? fuenteCorta(intervencion.citas[0]) : null].filter(Boolean).join(" · ")}
                    </p>
                  ) : null}
                  {intervencion.citas.length > 0 ? <ListaFuentes fuentes={intervencion.citas} titulo="Citas" /> : null}
                </div>
              </details>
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
        <p className={estilos.texto}>{moderador.primera}</p>
        {moderador.resto || resumen.citas.length > 0 ? (
          <details className={estilos.citas}>
            <summary>{moderador.resto ? "Leer más" : `Fuentes (${resumen.citas.length})`}</summary>
            {moderador.resto ? <p className={estilos.texto}>{moderador.resto}</p> : null}
            {resumen.citas.length > 0 ? <ListaFuentes fuentes={resumen.citas} titulo="Citas" /> : null}
          </details>
        ) : null}
        {esGanadora ? null : (
          <button type="button" className={estilos.irGanadora} onClick={() => onSeleccionar(resumen.zonaGanadora)}>
            Ver la #1
          </button>
        )}
      </div>
    </section>
  );
}
