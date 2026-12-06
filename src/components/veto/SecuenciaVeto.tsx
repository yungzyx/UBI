"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { citaNormativa, formatearNumero } from "@/components/porque/formato";
import type { ResultadoAnalisis, ZonaDescartada } from "@/lib/types";
import estilos from "./SecuenciaVeto.module.css";
import { Icono } from "@/components/ui/Icono";

/** brillo: la zona se ilumina con el puesto que habría tenido · veto: se apaga en rojo con su artículo · final: estado quieto. */
export type FaseVeto = "brillo" | "veto" | "final";

export interface EstadoVeto {
  zona: string;
  fase: FaseVeto | null; // null = todavía no parte (el mapa termina de encuadrar)
  animar: boolean;
}

function prefiereMenosMovimiento(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** La descartada que protagoniza el momento whoa: la primera prohibida (en la práctica, `descartadas[0]`). */
export function descartadaDestacada(resultado: ResultadoAnalisis | null): ZonaDescartada | null {
  return resultado?.descartadas.find((d) => d.normativa.permitido === false) ?? null;
}

/**
 * Orquesta la secuencia del veto con un timeline de GSAP (~3,5 s), una vez por resultado.
 * Sin GSAP, con `prefers-reduced-motion` o si algo falla, salta directo al estado final.
 * `iniciar` en false la deja en espera (fase null): así parte recién cuando el mapa terminó de pintarse.
 */
export function useSecuenciaVeto(resultado: ResultadoAnalisis | null, iniciar = true) {
  const descartada = descartadaDestacada(resultado);
  const zona = descartada?.zona ?? null;
  const [fase, setFase] = useState<FaseVeto | null>(null);
  const [animar, setAnimar] = useState(true);
  const [ejecucion, setEjecucion] = useState(0);
  const [cerrada, setCerrada] = useState(false);
  const tarjetaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!zona) return;
    let cancelado = false;
    let matar: (() => void) | undefined;
    setFase(null);
    setCerrada(false);
    if (!iniciar) return;
    if (prefiereMenosMovimiento()) {
      setAnimar(false);
      setFase("final");
      return;
    }
    setAnimar(true);
    import("gsap")
      .then(({ gsap }) => {
        if (cancelado) return;
        const tarjeta = tarjetaRef.current;
        const tl = gsap.timeline({ onComplete: () => setFase("final") });
        tl.call(() => setFase("brillo"), [], 0.9);
        if (tarjeta) {
          tl.set(tarjeta, { autoAlpha: 0, y: 24, scale: 0.94, x: 0 }, 0).to(
            tarjeta,
            { autoAlpha: 1, y: 0, scale: 1, duration: 0.5, ease: "back.out(1.6)" },
            0.95,
          );
          tl.fromTo(tarjeta, { x: -12 }, { x: 0, duration: 0.6, ease: "elastic.out(1, 0.3)", immediateRender: false }, 2.45);
        }
        tl.call(() => setFase("veto"), [], 2.4).to({}, { duration: 1.1 });
        matar = () => tl.kill();
      })
      .catch(() => {
        if (cancelado) return;
        setAnimar(false);
        setFase("final");
      });
    return () => {
      cancelado = true;
      matar?.();
    };
  }, [zona, ejecucion, iniciar]);

  const estado: EstadoVeto | null = useMemo(() => (zona ? { zona, fase, animar } : null), [zona, fase, animar]);
  return {
    estado,
    descartada,
    tarjetaRef,
    cerrada,
    cerrar: () => setCerrada(true),
    repetir: () => setEjecucion((n) => n + 1),
  };
}

interface TarjetaVetoProps {
  resultado: ResultadoAnalisis;
  descartada: ZonaDescartada;
  fase: FaseVeto | null;
  tarjetaRef: React.RefObject<HTMLDivElement | null>;
  onRepetir: () => void;
  onCerrar: () => void;
  onVerDetalle: (zona: string) => void;
}

/** Tarjeta sobre el mapa: «habría sido tu mejor opción» → «prohibido por el Plan Regulador, Art. …». Todo sale del ResultadoAnalisis. */
export function TarjetaVeto({ resultado, descartada, fase, tarjetaRef, onRepetir, onCerrar, onVerDetalle }: TarjetaVetoProps) {

  const zona = resultado.zonas.find((z) => z.id === descartada.zona);
  const nombre = zona?.nombre ?? descartada.zona;
  const puesto = descartada.posicionSinFiltro;
  const textoPuesto = puesto === 1 ? "habría sido tu mejor opción" : `habría quedado #${puesto}`;
  const { normativa } = descartada;
  const vetada = fase !== "brillo";

  return (
    <div ref={tarjetaRef} className={estilos.tarjeta} data-fase={fase ?? "espera"} role="status" aria-live="polite">
      <button type="button" className={estilos.cerrar} aria-label="Cerrar aviso" onClick={onCerrar}>
        <Icono nombre="cerrar" />
      </button>
      <p className={estilos.sello}>
        <Icono nombre={vetada ? "prohibido" : "estrella"} />{" "}
        {vetada ? "Prohibido por el Plan Regulador" : "Sin mirar el Plan Regulador…"}
      </p>
      <p className={estilos.nombre}>
        {nombre}
        {zona?.zonaPRC ? <span className={estilos.chip}>Zona PRC {zona.zonaPRC}</span> : null}
      </p>
      <p className={estilos.puntaje}>
        <span className={vetada ? estilos.tachado : undefined}>{formatearNumero(descartada.puntajeSinFiltro)}/100</span>{" "}
        · {textoPuesto}
      </p>
      <div className={estilos.norma} aria-hidden={!vetada}>
        {normativa.articulo ? <p className={estilos.articulo}>{normativa.articulo}</p> : null}
        <p className={estilos.razon} title={normativa.razon}>
          «{citaNormativa(normativa.razon)}»
        </p>
        <p className={estilos.nota}>La confirmación final corresponde a la DOM.</p>
      </div>
      {fase === "final" ? (
        <div className={estilos.acciones}>
          <button type="button" onClick={() => onVerDetalle(descartada.zona)}>
            Ver detalle
          </button>
          <button type="button" onClick={onRepetir}>
            <Icono nombre="repetir" /> Ver de nuevo
          </button>
        </div>
      ) : null}
    </div>
  );
}
