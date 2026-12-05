import type { Fuente, ResultadoEvaluador } from "@/lib/types";
import { ETIQUETA_DIMENSION, formatearNumero, formatearValor, fuentesUnicas } from "./formato";
import { LineaFuente, ListaFuentes } from "./ListaFuentes";
import estilos from "./PanelPorque.module.css";

function mismaFuente(a: Fuente, b: Fuente): boolean {
  return a.nombre === b.nombre && a.detalle === b.detalle && a.url === b.url && a.fecha === b.fecha;
}

export function EvidenciaEvaluador({ resultado }: { resultado: ResultadoEvaluador }) {
  const fuentesExtra = fuentesUnicas(resultado.fuente).filter(
    (fuente) => !resultado.evidencia.some((e) => mismaFuente(e.fuente, fuente)),
  );
  return (
    <article className={estilos.evaluador}>
      <header className={estilos.evaluadorCabecera}>
        <h4>{ETIQUETA_DIMENSION[resultado.dimension]}</h4>
        <span className={estilos.evaluadorPuntaje}>{formatearNumero(resultado.puntaje)}/100</span>
      </header>
      {resultado.evidencia.length === 0 ? (
        <p className={estilos.textoTenue}>Este evaluador no entregó evidencia.</p>
      ) : (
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
      )}
      <ListaFuentes fuentes={fuentesExtra} titulo="Otras fuentes del evaluador" />
    </article>
  );
}
