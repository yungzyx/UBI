"use client";

import { stagger, useAnimate, useReducedMotion } from "motion/react";
import { useLayoutEffect } from "react";

const CURVA = [0.32, 0.72, 0, 1] as const;

/**
 * Los hijos directos del elemento entran en cascada (opacidad y un leve desplazamiento) cada vez que cambia
 * `clave`. Solo anima transform y opacidad; con movimiento reducido no hace nada y todo queda en su estado final.
 */
export function useCascada<T extends HTMLElement>(clave: unknown) {
  const [alcance, animar] = useAnimate<T>();
  const reducido = useReducedMotion();

  // Antes del primer pintado: los hijos parten ocultos y no parpadean.
  useLayoutEffect(() => {
    const raiz = alcance.current;
    if (!raiz || reducido) return;
    const hijos = Array.from(raiz.children) as HTMLElement[];
    const animacion = animar(
      hijos,
      { opacity: [0, 1], transform: ["translateY(10px)", "translateY(0px)"] },
      { duration: 0.55, ease: CURVA, delay: stagger(0.045, { startDelay: 0.05 }) },
    );
    return () => animacion.stop();
  }, [clave, reducido, alcance, animar]);

  return alcance;
}
