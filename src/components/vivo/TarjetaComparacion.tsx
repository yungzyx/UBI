"use client";

import { motion } from "motion/react";
import { CifraAnimada } from "@/components/ui/CifraAnimada";
import { COMUNAS_UBI, type ComunaUBI } from "@/lib/comunas";
import { ETIQUETA_FACTOR } from "@/lib/factores";
import type { ComparacionPreferencia, FactorId } from "@/lib/types";
import estilos from "./TarjetaComparacion.module.css";

const nombreComuna = (c: string) => COMUNAS_UBI[c as ComunaUBI]?.nombre ?? c;
const uno = (n: number) => n.toLocaleString("es-CL", { maximumFractionDigits: 1 });

export interface TarjetaComparacionProps {
  comparacion: ComparacionPreferencia;
  nombreZona: (id: string) => string;
  onVer: (zona: string) => void;
  onCerrar: () => void;
}

/**
 * Tu preferencia frente a la mejor opción del motor. La preferencia manda en el top; esto muestra,
 * con cifras del código, cuánto se gana o se pierde por factor si se considera la otra comuna.
 */
export function TarjetaComparacion({ comparacion, nombreZona, onVer, onCerrar }: TarjetaComparacionProps) {
  const { preferencia, motor, diferencia, frase } = comparacion;
  const factores = (Object.entries(diferencia.porFactor) as [FactorId, number][])
    .filter(([, d]) => d !== 0)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 4);

  return (
    <motion.section
      className={estilos.tarjeta}
      data-riel="abajo" // el mapa encuadra el top por encima de esta tarjeta (margenEncuadre)
      aria-label="Comparación entre tu preferencia y la mejor opción del análisis"
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ type: "spring", stiffness: 220, damping: 24, delay: 0.2 }}
    >
      <header className={estilos.cabecera}>
        <h2 className={estilos.titulo}>Tu preferencia frente a la mejor opción</h2>
        <button type="button" className={estilos.cerrar} onClick={onCerrar} aria-label="Cerrar la comparación">
          ×
        </button>
      </header>

      <div className={estilos.lados}>
        <button
          type="button"
          className={estilos.lado}
          data-lado="preferencia"
          disabled={!preferencia.mejor}
          onClick={() => preferencia.mejor && onVer(preferencia.mejor.zona)}
        >
          <span className={estilos.rotulo}>Tu preferencia · {preferencia.comunas.map(nombreComuna).join(", ")}</span>
          {preferencia.mejor ? (
            <>
              <CifraAnimada className={estilos.puntaje} valor={preferencia.mejor.puntajeFinal} formatear={uno} />
              <span className={estilos.zona}>{nombreZona(preferencia.mejor.zona)}</span>
            </>
          ) : (
            <span className={estilos.zona}>Sin zonas donde tu negocio esté permitido</span>
          )}
        </button>

        <motion.span
          className={estilos.versus}
          aria-hidden="true"
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 14, delay: 0.55 }}
        >
          {diferencia.puntajeFinal > 0 ? `+${uno(diferencia.puntajeFinal)}` : uno(diferencia.puntajeFinal)}
        </motion.span>

        <button type="button" className={estilos.lado} data-lado="motor" onClick={() => onVer(motor.mejor.zona)}>
          <span className={estilos.rotulo}>Mejor del análisis · {nombreComuna(motor.comuna)}</span>
          <CifraAnimada className={estilos.puntaje} valor={motor.mejor.puntajeFinal} formatear={uno} />
          <span className={estilos.zona}>{nombreZona(motor.mejor.zona)}</span>
        </button>
      </div>

      {factores.length > 0 ? (
        <ul className={estilos.factores}>
          {factores.map(([f, d], i) => (
            <motion.li
              key={f}
              className={estilos.factor}
              data-signo={d > 0 ? "gana" : "pierde"}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.7 + i * 0.08 }}
            >
              {ETIQUETA_FACTOR[f]} <strong>{d > 0 ? `+${uno(d)}` : uno(d)}</strong>
            </motion.li>
          ))}
        </ul>
      ) : null}

      <p className={estilos.frase}>{frase}</p>
    </motion.section>
  );
}
