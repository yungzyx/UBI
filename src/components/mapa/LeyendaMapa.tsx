import { formatearNumero } from "@/components/porque/formato";
import type { ClaseEscala } from "./escala";
import estilos from "./MapaZonas.module.css";

const FUENTE = "Puntaje de 0 a 100. Fuente: motor de puntaje UBI, suma ponderada de los evaluadores.";

interface Props {
  escala: ClaseEscala[];
  hayDescartadas: boolean;
  hayAmbiguas: boolean;
  /** Mientras el mapa se pinta por departamento, la escala del puntaje final todavía no aplica. */
  atenuada?: boolean;
}

export function LeyendaMapa({ escala, hayDescartadas, hayAmbiguas, atenuada = false }: Props) {
  return (
    <div className={`${estilos.leyenda} ${atenuada ? estilos.leyendaAtenuada : ""}`} aria-label="Leyenda del mapa">
      <p className={estilos.leyendaTitulo}>
        Puntaje UBI{" "}
        <span className={estilos.leyendaInfo} tabIndex={0} role="note" aria-label={FUENTE} title={FUENTE}>
          i
        </span>
      </p>
      <div className={estilos.leyendaEscala}>
        {escala.map((clase) => (
          <div key={clase.color} className={estilos.leyendaClase}>
            <span className={estilos.leyendaColor} style={{ background: clase.color }} />
            <span>
              {formatearNumero(Math.round(clase.desde))}–{formatearNumero(Math.round(clase.hasta))}
            </span>
          </div>
        ))}
      </div>
      <ul className={estilos.leyendaSimbolos}>
        <li>
          <span className={estilos.leyendaTop}>1</span> Top 3
        </li>
        {hayDescartadas ? (
          <li>
            <span className={estilos.leyendaDescartada} /> Descartada (PRC)
          </li>
        ) : null}
        {hayAmbiguas ? (
          <li>
            <span className={estilos.leyendaAmbigua} /> Consultar DOM
          </li>
        ) : null}
        <li>
          <span className={estilos.leyendaSeleccion} /> Seleccionada
        </li>
      </ul>
    </div>
  );
}
