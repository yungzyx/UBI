import { ETIQUETA_FACTOR, factoresElegidos } from "@/lib/factores";
import type { FactorId } from "@/lib/types";
import { formatearNumero } from "./formato";
import estilos from "./RadarFactores.module.css";

const ANCHO = 400;
const ALTO = 250;
const CX = ANCHO / 2;
const CY = ALTO / 2 + 4;
const R = 84;
const ANILLOS = [25, 50, 75, 100];

export interface RadarFactoresProps {
  pesos: Record<FactorId, number>;
  puntajes: Record<FactorId, number>;
  /** Vector de la #1 para comparar (se dibuja punteado); se omite si la zona es la #1. */
  comparacion?: { etiqueta: string; puntajes: Record<FactorId, number> };
  etiqueta: string;
}

function punto(i: number, n: number, valor: number): [number, number] {
  const angulo = (2 * Math.PI * i) / n - Math.PI / 2;
  const r = (R * Math.max(0, Math.min(100, valor))) / 100;
  return [CX + r * Math.cos(angulo), CY + r * Math.sin(angulo)];
}

function poligono(factores: FactorId[], puntajes: Record<FactorId, number>): string {
  return factores
    .map((f, i) => punto(i, factores.length, puntajes[f] ?? 0).map((v) => v.toFixed(1)).join(","))
    .join(" ");
}

/** Pares de puntos del polígono, expuestos para test. */
export function verticesRadar(factores: FactorId[], puntajes: Record<FactorId, number>): [number, number][] {
  return factores.map((f, i) => punto(i, factores.length, puntajes[f] ?? 0));
}

/**
 * Radar del vector de percentiles de la zona: un eje por factor elegido (peso > 0), de 0 a 100.
 * Con menos de 3 factores no hay radar (las barras de abajo bastan).
 */
export function RadarFactores({ pesos, puntajes, comparacion, etiqueta }: RadarFactoresProps) {
  const factores = factoresElegidos(pesos);
  if (factores.length < 3) return null;
  const n = factores.length;
  const descripcion = factores.map((f) => `${ETIQUETA_FACTOR[f]} ${formatearNumero(puntajes[f] ?? 0)}`).join(", ");

  return (
    <figure className={estilos.radar}>
      <svg
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        role="img"
        aria-label={`Percentil por factor de ${etiqueta}: ${descripcion}`}
        className={estilos.svg}
      >
        {ANILLOS.map((a) => (
          <polygon key={a} className={estilos.anillo} points={poligono(factores, Object.fromEntries(factores.map((f) => [f, a])) as Record<FactorId, number>)} />
        ))}
        {factores.map((f, i) => {
          const [x, y] = punto(i, n, 100);
          const angulo = (2 * Math.PI * i) / n - Math.PI / 2;
          const [lx, ly] = [CX + R * 1.18 * Math.cos(angulo), CY + R * 1.18 * Math.sin(angulo)];
          const ancla = Math.abs(lx - CX) < 6 ? "middle" : lx > CX ? "start" : "end";
          return (
            <g key={f}>
              <line className={estilos.eje} x1={CX} y1={CY} x2={x} y2={y} />
              <text className={estilos.etiqueta} x={lx} y={ly} textAnchor={ancla} dominantBaseline="middle">
                {ETIQUETA_FACTOR[f]}
              </text>
            </g>
          );
        })}
        {comparacion ? <polygon className={estilos.comparacion} points={poligono(factores, comparacion.puntajes)} /> : null}
        <g className={estilos.zona}>
          <polygon className={estilos.relleno} points={poligono(factores, puntajes)} />
          {verticesRadar(factores, puntajes).map(([x, y], i) => (
            <circle key={factores[i]} className={estilos.vertice} cx={x} cy={y} r={3} />
          ))}
        </g>
      </svg>
      <figcaption className={estilos.leyenda}>
        <span>
          <span className={estilos.muestraZona} aria-hidden /> {etiqueta}
        </span>
        {comparacion ? (
          <span>
            <span className={estilos.muestraComparacion} aria-hidden /> {comparacion.etiqueta}
          </span>
        ) : null}
        <span className={estilos.nota}>Percentil 0-100 entre las zonas analizadas</span>
      </figcaption>
    </figure>
  );
}
