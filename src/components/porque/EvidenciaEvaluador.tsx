import type { Evidencia, FactorId, Fuente, ResultadoEvaluador } from "@/lib/types";
import {
  DESCRIPCION_DIMENSION,
  ETIQUETA_DIMENSION,
  formatearNumero,
  formatearPorcentaje,
  formatearValor,
  fuentesUnicas,
} from "./formato";
import { LineaFuente, ListaFuentes } from "./ListaFuentes";
import estilos from "./PanelPorque.module.css";

function mismaFuente(a: Fuente, b: Fuente): boolean {
  return a.nombre === b.nombre && a.detalle === b.detalle && a.url === b.url && a.fecha === b.fecha;
}

/** Datos de contexto que no sirven como cifra principal de un factor. */
const NO_PRINCIPAL = /^(percentil|mediana|manzanas|densidad)|toda providencia/i;

/**
 * La cifra que resume el factor: la primera evidencia numérica con unidad que no sea un dato de contexto
 * (percentiles, medianas, totales de la comuna). Sin ninguna así, la primera evidencia.
 */
export function cifraPrincipal(evidencia: Evidencia[]): Evidencia | undefined {
  return (
    evidencia.find((e) => typeof e.valor === "number" && e.unidad && !NO_PRINCIPAL.test(e.dato)) ??
    evidencia.find((e) => !NO_PRINCIPAL.test(e.dato)) ??
    evidencia[0]
  );
}

/** Nombre corto de una fuente («Censo de Población y Vivienda 2024, INE» → «Censo de Población y Vivienda 2024»). */
export function fuenteCorta(fuente: Fuente): string {
  return fuente.nombre.split(/[,(]/)[0]!.trim();
}

function ListaEvidencia({ resultado }: { resultado: ResultadoEvaluador }) {
  const fuentesExtra = fuentesUnicas(resultado.fuente).filter(
    (fuente) => !resultado.evidencia.some((e) => mismaFuente(e.fuente, fuente)),
  );
  return (
    <>
      <ul className={estilos.evidencias}>
        {resultado.evidencia.map((evidencia, i) => (
          <li key={i}>
            <div className={estilos.evidenciaDato}>
              <span>{evidencia.dato}</span>
              <strong>{formatearValor(evidencia.valor, evidencia.unidad)}</strong>
            </div>
            <LineaFuente fuente={evidencia.fuente} />
          </li>
        ))}
      </ul>
      <ListaFuentes fuentes={fuentesExtra} titulo="Otras fuentes del evaluador" />
    </>
  );
}

/** Evidencia plegada bajo una cifra: se abre con «Ver evidencia (n)». */
export function EvidenciaPlegada({ resultado }: { resultado: ResultadoEvaluador }) {
  if (resultado.evidencia.length === 0) return null;
  return (
    <details className={estilos.plegable}>
      <summary>Ver evidencia ({resultado.evidencia.length})</summary>
      <ListaEvidencia resultado={resultado} />
    </details>
  );
}

/** Un factor en una fila: percentil, peso, la cifra principal con su fuente y el resto de la evidencia plegada. */
export function FilaFactor({
  dimension,
  resultado,
  percentil,
  peso,
}: {
  dimension: FactorId;
  resultado: ResultadoEvaluador | undefined;
  percentil: number;
  peso: number;
}) {
  const cifra = resultado ? cifraPrincipal(resultado.evidencia) : undefined;
  const resumen = (
    <>
      <span className={estilos.dimensionFila} title={DESCRIPCION_DIMENSION[dimension]}>
        <span>{ETIQUETA_DIMENSION[dimension]}</span>
        <span className={estilos.dimensionPeso}>peso {formatearPorcentaje(peso)}</span>
        <strong title="Percentil entre las zonas analizadas">{formatearNumero(percentil)}</strong>
      </span>
      <span className={estilos.barra}>
        <span className={estilos.barraRelleno} style={{ width: `${Math.max(0, Math.min(100, percentil))}%` }} />
      </span>
      {cifra ? (
        <span className={estilos.factorCifra}>
          <strong>{formatearValor(cifra.valor, cifra.unidad)}</strong>
          <span className={estilos.factorDato}>{cifra.dato}</span>
          <span className={estilos.factorFuente}>{fuenteCorta(cifra.fuente)}</span>
        </span>
      ) : null}
    </>
  );
  // Toda la fila abre la evidencia completa: sin un enlace «Ver evidencia» extra por factor.
  return (
    <li className={estilos.factor}>
      {resultado && resultado.evidencia.length > 0 ? (
        <details className={estilos.factorPlegable}>
          <summary title={`Ver evidencia (${resultado.evidencia.length})`}>
            {resumen}
          </summary>
          <ListaEvidencia resultado={resultado} />
        </details>
      ) : (
        <div className={estilos.factorPlegable}>{resumen}</div>
      )}
    </li>
  );
}

export function EvidenciaEvaluador({ resultado }: { resultado: ResultadoEvaluador }) {
  return (
    <article className={estilos.evaluador}>
      <header className={estilos.evaluadorCabecera}>
        <h4>{ETIQUETA_DIMENSION[resultado.dimension]}</h4>
        <span className={estilos.evaluadorPuntaje}>{formatearNumero(resultado.puntaje)}/100</span>
      </header>
      {resultado.evidencia.length === 0 ? (
        <p className={estilos.textoTenue}>Este evaluador no entregó evidencia.</p>
      ) : (
        <ListaEvidencia resultado={resultado} />
      )}
    </article>
  );
}
