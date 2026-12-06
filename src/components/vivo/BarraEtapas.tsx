"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { formatearRestante, progresoEstimado } from "./ndjson";
import type { EstadoEnVivo, EtapaUI } from "./useAnalisisEnVivo";
import estilos from "./BarraEtapas.module.css";

const ORDEN: EtapaUI[] = ["interprete", "motor", "textos", "listo"];

// Sin cifras de zonas ni de comunas: la barra dice qué se está haciendo, no cuánto se recorre.
function etiqueta(etapa: EtapaUI): string {
  if (etapa === "interprete") return "Entendiendo tu negocio";
  if (etapa === "motor") return "Revisando zonas y Plan Regulador";
  if (etapa === "textos") return "Los departamentos deliberan";
  return "Listo";
}

/**
 * Barra flotante del análisis en vivo: en qué etapa va, un progreso estimado y una cuenta regresiva
 * que se recalibra con cada etapa (nunca llega a 0: dice «casi listo»).
 */
export function BarraEtapas({ vivo, visible }: { vivo: EstadoEnVivo; visible: boolean }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!visible) return;
    const t = setInterval(() => setAhora(Date.now()), 200);
    return () => clearInterval(t);
  }, [visible]);

  const actual = vivo.etapa ?? "interprete";
  const indice = ORDEN.indexOf(actual);
  const progreso = actual === "listo" ? 1 : progresoEstimado(ahora, vivo.inicio ?? ahora, vivo.finEstimado ?? ahora);
  const restante = (vivo.finEstimado ?? ahora) - ahora;

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          className={estilos.barra}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.98, transition: { duration: 0.35 } }}
          transition={{ type: "spring", stiffness: 260, damping: 24 }}
        >
          <ol className={estilos.etapas}>
            {ORDEN.slice(0, 3).map((etapa, i) => {
              const estado = i < indice ? "hecha" : i === indice ? "activa" : "pendiente";
              return (
                <li key={etapa} className={estilos.etapa} data-estado={estado}>
                  <span className={estilos.punto} aria-hidden="true">
                    {estado === "hecha" ? "✓" : i + 1}
                  </span>
                  <AnimatePresence mode="wait" initial={false}>
                    {estado === "activa" ? (
                      <motion.span
                        key={etiqueta(etapa)}
                        className={estilos.texto}
                        initial={{ opacity: 0, x: 6 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -6 }}
                      >
                        {etiqueta(etapa)}
                      </motion.span>
                    ) : null}
                  </AnimatePresence>
                </li>
              );
            })}
          </ol>
          <span className={estilos.restante}>{actual === "listo" ? "listo" : formatearRestante(restante)}</span>
          <span className={estilos.pista} aria-hidden="true">
            <motion.span className={estilos.relleno} animate={{ scaleX: progreso }} transition={{ ease: "linear", duration: 0.2 }} />
          </span>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
