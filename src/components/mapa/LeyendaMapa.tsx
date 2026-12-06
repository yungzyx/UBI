import { formatearNumero } from "@/components/porque/formato";
import type { ClaseEscala } from "./escala";
import estilos from "./MapaZonas.module.css";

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
      <p className={estilos.leyendaTitulo}>Puntaje UBI (0–100)</p>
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
          <span className={estilos.leyendaTop}>1</span> Top 3 recomendado
        </li>
        {hayDescartadas ? (
          <li>
            <span className={estilos.leyendaDescartada} /> Descartada por el Plan Regulador
          </li>
        ) : null}
        {hayAmbiguas ? (
          <li>
            <span className={estilos.leyendaAmbigua} /> Normativa ambigua: consultar con la DOM
          </li>
        ) : null}
        <li>
          <span className={estilos.leyendaSeleccion} /> Zona seleccionada
        </li>
      </ul>
      <p className={estilos.leyendaFuente}>Fuente: motor de puntaje UBI, suma ponderada de los evaluadores.</p>
    </div>
  );
}
