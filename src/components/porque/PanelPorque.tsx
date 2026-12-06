"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState, type CSSProperties, type KeyboardEvent } from "react";
import type { ResultadoAnalisis } from "@/lib/types";
import { EvidenciaPlegada, FilaFactor, fuenteCorta } from "./EvidenciaEvaluador";
import { DeliberacionZona, partirArgumento } from "./Deliberacion";
import { FranjaImpacto } from "./FranjaImpacto";
import { ListaFuentes } from "./ListaFuentes";
import { PlanTramites } from "./PlanTramites";
import { RadarFactores } from "./RadarFactores";
import {
  DESCRIPCION_DIMENSION,
  factoresElegidos,
  ETIQUETA_DIMENSION,
  estadoNormativa,
  formatearNumero,
  formatearPorcentaje,
} from "./formato";
import { buscarZona, type InfoZona } from "./modelo";
import estilos from "./PanelPorque.module.css";
import { CifraAnimada } from "@/components/ui/CifraAnimada";
import { Icono } from "@/components/ui/Icono";
import { COLOR_MEDALLA, NOMBRE_MEDALLA } from "@/components/mapa/medallas";
import { useCascada } from "@/components/ui/useCascada";

export interface PanelPorqueProps {
  resultado: ResultadoAnalisis | null;
  infoZonas: Record<string, InfoZona>;
  seleccion: string | null;
  onSeleccionar: (zona: string) => void;
  onVerLocales: (zonaIds: string[]) => void;
  cargando?: boolean;
  /** El resultado llegó y la Deliberación del top todavía no: la pestaña Debate lo dice. */
  deliberando?: boolean;
}

function nombreDe(infoZonas: Record<string, InfoZona>, zona: string): string {
  return infoZonas[zona]?.nombre ?? zona;
}

/** Zonas del top (permitidas) que el plan de trámites ofrece como salida si la zona elegida no sirve. */
function alternativasDe(resultado: ResultadoAnalisis, infoZonas: Record<string, InfoZona>) {
  return topElegible(resultado).map((z) => ({ id: z.zona, nombre: nombreDe(infoZonas, z.zona) }));
}

/** Gota de vidrio detrás de la fila elegida: se desliza de una fila a otra al cambiar la selección. */
function IndicadorSeleccion() {
  return (
    <motion.span
      layoutId="seleccion-ranking"
      className={estilos.indicador}
      transition={{ type: "spring", bounce: 0.18, visualDuration: 0.35 }}
      aria-hidden
    />
  );
}

/** El ranking solo muestra el top elegible: zonas que el Plan Regulador permite (nunca descartadas ni ambiguas). */
export function topElegible(resultado: ResultadoAnalisis) {
  return resultado.top.filter((z) => z.normativa.permitido === true).slice(0, 3);
}

const zonasTexto = (n: number) => `${formatearNumero(n)} ${n === 1 ? "zona" : "zonas"}`;

/**
 * Por qué no hay top. UBI nunca recomienda una zona que el Plan Regulador no permite con certeza
 * (AGENTS.md, regla 4): sin uso equivalente todas quedan ambiguas, y si el giro está prohibido en
 * todas, se descartan. En ambos casos el usuario tiene que saberlo, no ver un ranking vacío.
 */
export function avisoSinTop(resultado: ResultadoAnalisis): { titulo: string; texto: string } | null {
  if (topElegible(resultado).length > 0) return null;
  const ambiguas = resultado.todas.filter((z) => z.normativa.permitido === "ambiguo").length;
  const descartadas = resultado.descartadas.length;
  if (!resultado.perfil.factores.giroNormativa) {
    return {
      titulo: `No podemos confirmar dónde se permite «${resultado.perfil.descripcionGiro}»`,
      texto:
        `Tu giro no aparece en el Plan Regulador que tenemos digitalizado, así que las ${zonasTexto(ambiguas + descartadas)} ` +
        "analizadas quedan «a consultar». UBI no recomienda una zona sin saber si tu giro está permitido ahí: " +
        "antes de arrendar, consulta en la Dirección de Obras Municipales (DOM) de la comuna.",
    };
  }
  return {
    titulo: "Ninguna zona analizada permite tu giro",
    texto:
      `El Plan Regulador prohíbe tu giro en ${zonasTexto(descartadas)}` +
      (ambiguas > 0 ? ` y en otras ${zonasTexto(ambiguas)} la norma no es clara.` : ".") +
      " Prueba en otra comuna o consulta en la Dirección de Obras Municipales (DOM).",
  };
}

function ResumenRanking({
  resultado,
  infoZonas,
  seleccion,
  onSeleccionar,
}: Omit<PanelPorqueProps, "onVerLocales" | "resultado"> & { resultado: ResultadoAnalisis }) {
  return (
    <section className={estilos.ranking} aria-label="Ranking de zonas">
      <h2 className="solo-lectores">Tus mejores zonas</h2>
      <ol className={estilos.rankingLista}>
        {topElegible(resultado).map((zona, i) => (
          <li key={zona.zona}>
            <button
              type="button"
              className={`${estilos.rankingItem} ${i === 0 ? estilos.rankingMejor : ""}`}
              aria-pressed={seleccion === zona.zona}
              onClick={() => onSeleccionar(zona.zona)}
            >
              {seleccion === zona.zona ? <IndicadorSeleccion /> : null}
              {/* La mejor opción lleva una luz que recorre su borde. */}
              {i === 0 ? <span className={estilos.aura} aria-hidden /> : null}
              <span
                className={`${estilos.rankingNumero} ${estilos.medalla}`}
                style={{ "--medalla": COLOR_MEDALLA[i] } as CSSProperties}
                aria-label={`Puesto ${i + 1}, medalla de ${NOMBRE_MEDALLA[i]}`}
              >
                {i + 1}
              </span>
              <span className={estilos.rankingNombre}>
                {nombreDe(infoZonas, zona.zona)}
              </span>
              <span className={estilos.rankingPuntaje}>{formatearNumero(zona.puntajeFinal)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

const PESTANAS = [
  { id: "porque", etiqueta: "Por qué" },
  { id: "debate", etiqueta: "Debate" },
  { id: "factores", etiqueta: "Factores" },
] as const;
type IdPestana = (typeof PESTANAS)[number]["id"];

/** Flechas izquierda y derecha mueven el foco entre pestañas y las activan (patrón de pestañas de la ARIA). */
function moverConFlechas(evento: KeyboardEvent<HTMLDivElement>) {
  if (evento.key !== "ArrowRight" && evento.key !== "ArrowLeft") return;
  const botones = [...evento.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const actual = botones.indexOf(document.activeElement as HTMLButtonElement);
  if (actual < 0) return;
  const siguiente = botones[(actual + (evento.key === "ArrowRight" ? 1 : botones.length - 1)) % botones.length];
  siguiente?.focus();
  siguiente?.click();
  evento.preventDefault();
}

function DetalleRankeada({
  resultado,
  zonaId,
  infoZonas,
  onVerLocales,
  onSeleccionar,
  deliberando = false,
}: {
  resultado: ResultadoAnalisis;
  zonaId: string;
  infoZonas: Record<string, InfoZona>;
  onVerLocales: (zonaIds: string[]) => void;
  onSeleccionar: (zona: string) => void;
  deliberando?: boolean;
}) {
  const cascada = useCascada<HTMLElement>(zonaId);
  // El debate es lo que el demo muestra primero; si la zona no está en el top (sin debate), parte en «Por qué».
  const [pestana, setPestana] = useState<IdPestana>("debate");
  const encontrada = buscarZona(resultado, zonaId);
  if (!encontrada || encontrada.tipo !== "rankeada") return null;
  const { datos, puesto, total, enTop } = encontrada;
  const info = infoZonas[zonaId];
  const explicacion = resultado.explicacion.porZona.find((e) => e.zona === zonaId);
  const estado = estadoNormativa(datos.normativa);
  const pesos = resultado.perfil.pesos;

  const pestanas = PESTANAS.filter((p) => p.id !== "debate" || ((resultado.deliberacion || deliberando) && enTop));
  const activa = pestanas.some((p) => p.id === pestana) ? pestana : "porque";
  const argumento = explicacion ? partirArgumento(explicacion.texto) : null;
  // Las dos primeras fuentes a la vista y el resto como «+N»; la lista completa va al desplegar.
  const nombresFuentes = explicacion ? [...new Set(explicacion.citas.map(fuenteCorta))] : [];
  const fuentesExplicacion =
    nombresFuentes.slice(0, 2).join(" · ") + (nombresFuentes.length > 2 ? ` +${nombresFuentes.length - 2}` : "");

  return (
    <section ref={cascada} className={estilos.detalle} aria-labelledby="titulo-detalle">
      <header className={estilos.detalleCabecera}>
        <div>
          <p
            className={`${estilos.detallePuesto} ${enTop && enTop <= 3 ? estilos.medalla : ""}`}
            style={enTop && enTop <= 3 ? ({ "--medalla": COLOR_MEDALLA[enTop - 1] } as CSSProperties) : undefined}
          >
            {enTop ? `#${enTop}` : `Puesto ${puesto} de ${total}`}
          </p>
          <h2 id="titulo-detalle" className={estilos.detalleNombre}>
            {info?.nombre ?? zonaId}
          </h2>
          {info?.zonaPRC ? <p className={estilos.detalleZonaPRC}>Zona PRC {info.zonaPRC}</p> : null}
        </div>
        <div className={estilos.detallePuntaje} title="Puntaje UBI: suma ponderada de los factores según tus prioridades">
          <CifraAnimada valor={datos.puntajeFinal} formatear={formatearNumero} className={estilos.detalleCifra} />
          <span className={estilos.detalleSobre}>/100</span>
        </div>
      </header>

      <details className={estilos.norma} data-tono={estado.tono}>
        <summary>
          <Icono nombre={estado.tono === "permitido" ? "check" : estado.tono === "ambiguo" ? "alerta" : "prohibido"} />
          <strong>{estado.titulo}</strong>
          {datos.normativa.articulo ? <span className={estilos.normaArticulo}>{datos.normativa.articulo}</span> : null}
        </summary>
        <p>{datos.normativa.razon}</p>
        <EvidenciaPlegada resultado={datos.normativa} />
      </details>

      <div className={estilos.acciones}>
        <button type="button" className={estilos.botonLocales} onClick={() => onVerLocales([zonaId])}>
          Ver locales disponibles
          <span className={estilos.botonIcono} aria-hidden>
            <Icono nombre="flecha" />
          </span>
        </button>
        <PlanTramites perfil={resultado.perfil} zona={zonaId} alternativas={alternativasDe(resultado, infoZonas)} />
      </div>

      <div>
        <div className={estilos.pestanas} role="tablist" aria-label="Detalle de la zona" onKeyDown={moverConFlechas}>
          {pestanas.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              id={`pestana-${p.id}`}
              aria-selected={activa === p.id}
              aria-controls={`panel-${p.id}`}
              tabIndex={activa === p.id ? 0 : -1}
              className={estilos.pestana}
              onClick={() => setPestana(p.id)}
            >
              {activa === p.id ? (
                <motion.span
                  layoutId="pestana-activa"
                  className={estilos.pestanaGota}
                  transition={{ type: "spring", bounce: 0.2, visualDuration: 0.32 }}
                  aria-hidden
                />
              ) : null}
              <span className={estilos.pestanaTexto}>{p.etiqueta}</span>
            </button>
          ))}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activa}
            role="tabpanel"
            id={`panel-${activa}`}
            aria-labelledby={`pestana-${activa}`}
            className={estilos.panelPestana}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
          >
            {activa === "porque" ? (
              argumento && explicacion ? (
                <div className={estilos.explicacion}>
                  <p>{argumento.primera}</p>
                  {argumento.resto || explicacion.citas.length > 0 ? (
                    <details className={estilos.plegable}>
                      <summary>
                        {argumento.resto ? "Leer más" : "Fuentes"}
                        {fuentesExplicacion ? <span className={estilos.plegableFuentes}> · {fuentesExplicacion}</span> : null}
                      </summary>
                      {argumento.resto ? <p>{argumento.resto}</p> : null}
                      {explicacion.citas.length > 0 ? <ListaFuentes fuentes={explicacion.citas} titulo="Citas" /> : null}
                    </details>
                  ) : null}
                </div>
              ) : (
                <p className={estilos.textoTenue}>Sin explicación redactada: revisa la pestaña Factores.</p>
              )
            ) : null}

            {activa === "debate" && resultado.deliberacion ? (
              <DeliberacionZona
                deliberacion={resultado.deliberacion}
                perfil={resultado.perfil}
                zona={zonaId}
                nombreGanadora={nombreDe(infoZonas, resultado.deliberacion.resumen.zonaGanadora)}
                onSeleccionar={onSeleccionar}
              />
            ) : activa === "debate" ? (
              <p className={estilos.textoTenue} role="status">
                Los departamentos están deliberando sobre el top…
              </p>
            ) : null}

            {activa === "factores" ? (
              <>
                <RadarFactores
                  pesos={pesos}
                  puntajes={datos.puntajes}
                  etiqueta={info?.nombre ?? zonaId}
                  comparacion={
                    resultado.top[0] && resultado.top[0].zona !== zonaId
                      ? { etiqueta: `#1 ${nombreDe(infoZonas, resultado.top[0].zona)}`, puntajes: resultado.top[0].puntajes }
                      : undefined
                  }
                />
                <ul className={estilos.dimensiones}>
                  {factoresElegidos(pesos).map((dimension) => (
                    <FilaFactor
                      key={dimension}
                      dimension={dimension}
                      resultado={datos.resultados.find((r) => r.dimension === dimension)}
                      percentil={datos.puntajes[dimension]}
                      peso={pesos[dimension]}
                    />
                  ))}
                </ul>
              </>
            ) : null}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}

export function PanelPorque({
  resultado,
  infoZonas,
  seleccion,
  onSeleccionar,
  onVerLocales,
  cargando,
  deliberando,
}: PanelPorqueProps) {
  if (!resultado) {
    return (
      <div className={estilos.panel} aria-busy={cargando}>
        {cargando ? (
          <section className={estilos.vacio} role="status">
            <h2>Analizando zonas…</h2>
            <p className={estilos.textoTenue}>Suele tardar entre 10 y 15 segundos. Mientras, UBI:</p>
            <ol>
              <li>interpreta tu negocio y elige sus factores</li>
              <li>revisa el Plan Regulador zona por zona</li>
              <li>puntúa cada factor con datos reales</li>
              <li>redacta el porqué y la deliberación</li>
            </ol>
            <div className={estilos.esqueletoRanking} aria-hidden>
              <span />
              <span />
              <span />
            </div>
          </section>
        ) : (
          <section className={estilos.vacio}>
            <h2>Tus mejores zonas aparecerán aquí</h2>
          </section>
        )}
      </div>
    );
  }

  const sinTop = avisoSinTop(resultado);
  if (sinTop) {
    return (
      <div className={estilos.panel} aria-busy={cargando}>
        <FranjaImpacto resultado={resultado} />
        <section className={estilos.vacio} role="status">
          <h2>{sinTop.titulo}</h2>
          <p className={estilos.textoTenue}>{sinTop.texto}</p>
        </section>
      </div>
    );
  }

  const seleccionada = seleccion ? buscarZona(resultado, seleccion) : null;

  return (
    <div className={estilos.panel} aria-busy={cargando}>
      <FranjaImpacto resultado={resultado} />
      <ResumenRanking resultado={resultado} infoZonas={infoZonas} seleccion={seleccion} onSeleccionar={onSeleccionar} />
      {seleccionada && seleccionada.tipo !== "descartada" && seleccionada.datos.normativa.permitido === true ? (
        <DetalleRankeada
          resultado={resultado}
          zonaId={seleccionada.datos.zona}
          infoZonas={infoZonas}
          onVerLocales={onVerLocales}
          onSeleccionar={onSeleccionar}
          deliberando={deliberando}
        />
      ) : (
        <p className={estilos.textoTenue}>Selecciona una zona en el mapa o en el ranking para ver su porqué.</p>
      )}
    </div>
  );
}
