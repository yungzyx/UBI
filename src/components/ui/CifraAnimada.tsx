"use client";

import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { useRef } from "react";

gsap.registerPlugin(useGSAP);

/**
 * Muestra `valor` ya formateado. Al montar o cambiar el valor, sube desde 0 hasta el valor exacto (~0,9 s).
 * El texto inicial y final es siempre el valor real; con movimiento reducido no se anima.
 */
export function CifraAnimada({
  valor,
  formatear,
  className,
}: {
  valor: number;
  formatear: (n: number) => string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const contador = { n: 0 };
        gsap.to(contador, {
          n: valor,
          duration: 0.9,
          ease: "expo.out",
          onUpdate: () => {
            el.textContent = formatear(Math.round(contador.n * 10) / 10);
          },
          onComplete: () => {
            el.textContent = formatear(valor);
          },
        });
        return () => {
          el.textContent = formatear(valor);
        };
      });
      return () => mm.revert();
    },
    { dependencies: [valor], revertOnUpdate: true },
  );

  return (
    <span ref={ref} className={className}>
      {formatear(valor)}
    </span>
  );
}
