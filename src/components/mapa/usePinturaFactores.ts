"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { factoresElegidos } from "@/lib/factores";
import type { FactorId, ResultadoAnalisis } from "@/lib/types";

/** Un paso de la pintura: el mapa se colorea por el percentil de este factor. */
export interface PasoPintura {
  factor: FactorId;
  peso: number;
  indice: number; // 0-based
  total: number;
}

/** Duración de cada departamento y tope de la secuencia completa (la pintura nunca pasa de 3 s). */
const MS_POR_FACTOR = 550;
const MS_TOTAL_MAX = 2600;

function prefiereMenosMovimiento(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/**
 * Pinta el mapa departamento por departamento (factores con peso > 0, de mayor a menor) antes del color final.
 * Corre una vez por resultado; con `prefers-reduced-motion` o sin factores, no corre.
 * El avance va atado al resultado: el primer render de un resultado nuevo ya muestra el primer factor
 * (sin un cuadro con el color final) y nunca hereda el «terminada» del anterior.
 */
export function usePinturaFactores(resultado: ResultadoAnalisis | null) {
  const factores = useMemo(
    () => (resultado && !prefiereMenosMovimiento() ? factoresElegidos(resultado.perfil.pesos) : []),
    [resultado],
  );
  const [avance, setAvance] = useState<{ para: ResultadoAnalisis | null; indice: number }>({ para: null, indice: 0 });

  useEffect(() => {
    if (!resultado || factores.length === 0) return;
    const duracion = Math.min(MS_POR_FACTOR, MS_TOTAL_MAX / factores.length);
    const timers = factores.map((_, i) =>
      setTimeout(
        // Nunca retrocede: si ya se saltó (indice = Infinity), el timer no la reinicia.
        () => setAvance((a) => (a.para === resultado && a.indice > i + 1 ? a : { para: resultado, indice: i + 1 })),
        (i + 1) * duracion,
      ),
    );
    return () => timers.forEach(clearTimeout);
  }, [resultado, factores]);

  const indice = avance.para === resultado ? avance.indice : 0;
  const factor = factores[indice];
  const paso: PasoPintura | null =
    resultado && factor
      ? { factor, peso: resultado.perfil.pesos[factor], indice, total: factores.length }
      : null;

  const saltar = useCallback(() => setAvance({ para: resultado, indice: Infinity }), [resultado]);

  return { paso, terminada: resultado !== null && paso === null, saltar };
}
