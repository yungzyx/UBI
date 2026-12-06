"use client";

import { useState } from "react";
import type { ResultadoAnalisis } from "@/lib/types";
import { EvidenciaEvaluador } from "./EvidenciaEvaluador";
import { DeliberacionZona } from "./Deliberacion";
import { FranjaImpacto } from "./FranjaImpacto";
import { ListaFuentes } from "./ListaFuentes";
import { PlanTramites } from "./PlanTramites";
import { RadarFactores } from "./RadarFactores";
import { TarjetaDescartada } from "./TarjetaDescartada";
import {
  DESCRIPCION_DIMENSION,
  factoresElegidos,
  ETIQUETA_DIMENSION,
  estadoNormativa,
  formatearNumero,
  formatearPorcentaje,
} from "./formato";
import { buscarZona, puestoSinFiltro, type InfoZona } from "./modelo";
import estilos from "./PanelPorque.module.css";

export interface PanelPorqueProps {
  resultado: ResultadoAnalisis | null;
  infoZonas: Record<string, InfoZona>;
  seleccion: string | null;
  onSeleccionar: (zona: string) => void;
  onVerLocales: (zonaIds: string[]) => void;
  cargando?: boolean;
}

function nombreDe(infoZonas: Record<string, InfoZona>, zona: string): string {
  return infoZonas[zona]?.nombre ?? zona;
}

/** Zonas del top (permitidas) que el plan de trámites ofrece como salida si la zona elegida no sirve. */
function alternativasDe(resultado: ResultadoAnalisis, infoZonas: Record<string, InfoZona>) {
  return resultado.top.map((z) => ({ id: z.zona, nombre: nombreDe(infoZonas, z.zona) }));
}

/** Descartadas que se listan antes de «Ver más»: las de mayor puntaje sin filtro (van ordenadas así). */
const DESCARTADAS_VISIBLES = 3;

function ResumenRanking({
  resultado,
  infoZonas,
  seleccion,
  onSeleccionar,
}: Omit<PanelPorqueProps, "onVerLocales" | "resultado"> & { resultado: ResultadoAnalisis }) {
  const [verTodas, setVerTodas] = useState(false);
  const indiceSeleccion = resultado.descartadas.findIndex((z) => z.zona === seleccion);
  const visibles =
    verTodas || indiceSeleccion >= DESCARTADAS_VISIBLES
      ? resultado.descartadas
      : resultado.descartadas.slice(0, DESCARTADAS_VISIBLES);
  const ocultas = resultado.descartadas.length - visibles.length;
  return (
    <section className={estilos.ranking} aria-label="Ranking de zonas">
      <h2 className={estilos.tituloSeccion}>Tus mejores zonas</h2>
      <ol className={estilos.rankingLista}>
        {resultado.top.map((zona, i) => (
          <li key={zona.zona}>
            <button
              type="button"
              className={estilos.rankingItem}
              aria-pressed={seleccion === zona.zona}
              onClick={() => onSeleccionar(zona.zona)}
            >
              <span className={estilos.rankingNumero}>{i + 1}</span>
              <span className={estilos.rankingNombre}>
                {nombreDe(infoZonas, zona.zona)}
                {zona.normativa.permitido === "ambiguo" ? (
                  <small className={estilos.rankingAmbigua}>⚠ Consultar con la DOM</small>
                ) : null}
              </span>
              <span className={estilos.rankingPuntaje}>{formatearNumero(zona.puntajeFinal)}</span>
            </button>
          </li>
        ))}
      </ol>
      {visibles.map((zona) => (
        <button
          key={zona.zona}
          type="button"
          className={estilos.rankingDescartada}
          aria-pressed={seleccion === zona.zona}
          onClick={() => onSeleccionar(zona.zona)}
        >
          <span className={estilos.rankingDescartadaIcono} aria-hidden>
            {zona.normativa.permitido === "ambiguo" ? "⚠" : "✕"}
          </span>
          <span className={estilos.rankingNombre}>
            <span className={estilos.tachado}>{nombreDe(infoZonas, zona.zona)}</span>
            <small>
              {zona.normativa.permitido === "ambiguo" ? "Consultar con la DOM" : "Descartada por el Plan Regulador"}
            </small>
          </span>
          <span className={estilos.rankingHabria}>
            habría sacado <strong>{formatearNumero(zona.puntajeSinFiltro)}</strong>
          </span>
        </button>
      ))}
      {ocultas > 0 ? (
        <button type="button" className={estilos.verMasDescartadas} onClick={() => setVerTodas(true)}>
          Ver {ocultas} zonas descartadas más
        </button>
      ) : null}
    </section>
  );
}

function DetalleRankeada({
  resultado,
  zonaId,
  infoZonas,
  onVerLocales,
  onSeleccionar,
}: {
  resultado: ResultadoAnalisis;
  zonaId: string;
  infoZonas: Record<string, InfoZona>;
  onVerLocales: (zonaIds: string[]) => void;
  onSeleccionar: (zona: string) => void;
}) {
  const encontrada = buscarZona(resultado, zonaId);
  if (!encontrada || encontrada.tipo !== "rankeada") return null;
  const { datos, puesto, total, enTop } = encontrada;
  const info = infoZonas[zonaId];
  const explicacion = resultado.explicacion.porZona.find((e) => e.zona === zonaId);
  const estado = estadoNormativa(datos.normativa);
  const pesos = resultado.perfil.pesos;
  const resultados = [datos.normativa, ...datos.resultados.filter((r) => r.dimension !== "normativa")];

  return (
    <section className={estilos.detalle} aria-labelledby="titulo-detalle">
      <header className={estilos.detalleCabecera}>
        <div>
          <p className={estilos.detallePuesto}>
            {enTop ? `Recomendación n.º ${enTop}` : `Puesto ${puesto} de ${total}`}
          </p>
          <h2 id="titulo-detalle" className={estilos.detalleNombre}>
            {info?.nombre ?? zonaId}
            {info?.zonaPRC ? <span className={estilos.chipPRC}>Zona PRC {info.zonaPRC}</span> : null}
          </h2>
        </div>
        <div className={estilos.detallePuntaje} title="Suma ponderada según tus prioridades">
          <span className={estilos.detalleCifra}>{formatearNumero(datos.puntajeFinal)}</span>
          <span className={estilos.detalleSobre}>/100</span>
        </div>
      </header>
      <p className={estilos.notaPuntaje}>Puntaje UBI: suma ponderada de los evaluadores según tus prioridades.</p>

      <div className={estilos[`normativa_${estado.tono}`]}>
        <strong>
          {estado.tono === "permitido" ? "✓ " : estado.tono === "ambiguo" ? "⚠ " : "✕ "}
          {estado.titulo}
        </strong>
        <span>
          {datos.normativa.razon}
          {datos.normativa.articulo ? ` (${datos.normativa.articulo})` : ""}
        </span>
      </div>

      <button type="button" className={estilos.botonLocales} onClick={() => onVerLocales([zonaId])}>
        Ver locales disponibles
      </button>

      <PlanTramites perfil={resultado.perfil} zona={zonaId} alternativas={alternativasDe(resultado, infoZonas)} />

      <h3 className={estilos.tituloSeccion}>Por qué esta zona</h3>
      {explicacion ? (
        <div className={estilos.explicacion}>
          <p>{explicacion.texto}</p>
          <ListaFuentes fuentes={explicacion.citas} titulo="Citas" />
        </div>
      ) : (
        <p className={estilos.textoTenue}>
          No hay explicación redactada para esta zona; abajo están los datos de cada evaluador con sus fuentes.
        </p>
      )}

      {resultado.deliberacion && enTop ? (
        <DeliberacionZona
          deliberacion={resultado.deliberacion}
          perfil={resultado.perfil}
          zona={zonaId}
          nombreGanadora={nombreDe(infoZonas, resultado.deliberacion.resumen.zonaGanadora)}
          onSeleccionar={onSeleccionar}
        />
      ) : null}

      <h3 className={estilos.tituloSeccion}>Puntaje por factor</h3>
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
        {factoresElegidos(pesos).map((dimension) => {
          const valor = datos.puntajes[dimension];
          return (
            <li key={dimension} title={DESCRIPCION_DIMENSION[dimension]}>
              <div className={estilos.dimensionFila}>
                <span>{ETIQUETA_DIMENSION[dimension]}</span>
                <span className={estilos.dimensionPeso}>peso {formatearPorcentaje(pesos[dimension])}</span>
                <strong>{formatearNumero(valor)}</strong>
              </div>
              <div className={estilos.barra}>
                <div className={estilos.barraRelleno} style={{ width: `${Math.max(0, Math.min(100, valor))}%` }} />
              </div>
            </li>
          );
        })}
      </ul>

      <h3 className={estilos.tituloSeccion}>Evidencia y fuentes</h3>
      <div className={estilos.evaluadores}>
        {resultados.map((r, i) => (
          <EvidenciaEvaluador key={`${r.dimension}-${i}`} resultado={r} />
        ))}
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
}: PanelPorqueProps) {
  if (!resultado) {
    return (
      <div className={estilos.panel} aria-busy={cargando}>
        <section className={estilos.vacio}>
          <h2>{cargando ? "Analizando zonas…" : "El porqué de cada zona"}</h2>
          <ol>
            <li>Describe tu negocio, tu público y tu presupuesto.</li>
            <li>UBI revisa primero el Plan Regulador y descarta las zonas donde tu giro no está permitido.</li>
            <li>Luego puntúa los factores que importan para tu negocio y te explica cada cifra con su fuente.</li>
          </ol>
        </section>
      </div>
    );
  }

  const seleccionada = seleccion ? buscarZona(resultado, seleccion) : null;
  const destacada = resultado.explicacion.descartadaDestacada;

  return (
    <div className={estilos.panel} aria-busy={cargando}>
      <FranjaImpacto resultado={resultado} />
      <ResumenRanking resultado={resultado} infoZonas={infoZonas} seleccion={seleccion} onSeleccionar={onSeleccionar} />
      {seleccionada?.tipo === "descartada" ? (
        <TarjetaDescartada
          descartada={seleccionada.datos}
          nombre={nombreDe(infoZonas, seleccionada.datos.zona)}
          zonaPRC={infoZonas[seleccionada.datos.zona]?.zonaPRC}
          explicacion={destacada}
          puestoSinFiltro={puestoSinFiltro(resultado, seleccionada.datos)}
        />
      ) : null}
      {seleccionada?.tipo === "descartada" ? (
        <PlanTramites
          perfil={resultado.perfil}
          zona={seleccionada.datos.zona}
          alternativas={alternativasDe(resultado, infoZonas)}
        />
      ) : seleccionada ? (
        <DetalleRankeada
          resultado={resultado}
          zonaId={seleccionada.datos.zona}
          infoZonas={infoZonas}
          onVerLocales={onVerLocales}
          onSeleccionar={onSeleccionar}
        />
      ) : (
        <p className={estilos.textoTenue}>Selecciona una zona en el mapa o en el ranking para ver su porqué.</p>
      )}
    </div>
  );
}
