"use client";

import type { Map as MapaMapLibre } from "maplibre-gl";
import { type RefObject, useEffect, useRef } from "react";
import {
  type Caja,
  type Parada,
  type Punto,
  VELOCIDAD_PX_S,
  avanzar,
  distanciaM,
  duracionTramoMs,
  interpolar,
  limitar,
  suavizar,
} from "./paseo";

/** Ubi se para a la izquierda de la medalla, con los pies en el suelo. */
const LADO: Punto = { x: -40, y: 18 };

function cajaLibre(contenedor: HTMLElement): Caja {
  const c = contenedor.getBoundingClientRect();
  const izq = document.querySelector('[data-riel="izq"]')?.getBoundingClientRect().right ?? c.left;
  const der = document.querySelector('[data-riel="der"]')?.getBoundingClientRect().left ?? c.right;
  return { x0: izq + 56, x1: der - 56, y0: c.top + 120, y1: c.bottom - 18 };
}

/**
 * Mueve a Ubi (con `translate`, sin re-render) desde su dock hasta `destino` y de vuelta.
 * Desde el dock camina en pantalla hacia la primera medalla (más rápido cuanto más lejos, para
 * alcanzarla aunque la cámara vuele). Al llegar queda pegado a ella: si la cámara gira, Ubi se mueve
 * con el mapa como si estuviera parado en él. **De una medalla a otra camina sobre el suelo**: recorre
 * el tramo entre las dos zonas en coordenadas del mapa, así se le ve ir de A a B aunque la cámara
 * vuele. Solo en pantalla ancha y sin `prefers-reduced-motion`.
 * Marca en el elemento `data-caminando`, `data-dir` (izq/der) y `data-en-mapa`.
 */
export function usePaseo(
  raiz: RefObject<HTMLDivElement | null>,
  mapa: MapaMapLibre | null,
  destino: Parada | null,
  onLlegar: (parada: Parada) => void,
) {
  const destinoRef = useRef(destino);
  const onLlegarRef = useRef(onLlegar);
  useEffect(() => {
    destinoRef.current = destino;
    onLlegarRef.current = onLlegar;
  }, [destino, onLlegar]);

  useEffect(() => {
    const el = raiz.current;
    if (!el || !mapa) return;
    if (!window.matchMedia("(min-width: 1101px)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const contenedor = mapa.getContainer();
    let desplazamiento: Punto = { x: 0, y: 0 };
    // Pegado a su destino (id de la zona o "dock"): ya llegó y lo sigue sin caminar.
    let pegado: string | null = "dock";
    // Destino de la última vuelta, para notar cuándo cambia.
    let claveAnterior = "dock";
    // Tramo sobre el suelo entre dos medallas (en [lng, lat]).
    let tramo: { desde: [number, number]; hasta: Parada; t0: number; ms: number } | null = null;
    let ultimo = performance.now();
    let cuadro = 0;

    const marcar = (clave: string, valor: string) => {
      if (el.dataset[clave] !== valor) el.dataset[clave] = valor;
    };

    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - ultimo) / 1000);
      ultimo = t;
      const r = el.getBoundingClientRect();
      // Pies de Ubi en su dock (el rect ya incluye el translate actual).
      const dock: Punto = { x: r.left + r.width / 2 - desplazamiento.x, y: r.bottom - desplazamiento.y };
      const c = contenedor.getBoundingClientRect();
      const caja = cajaLibre(contenedor);
      const d = destinoRef.current;

      const actual: Punto = { x: dock.x + desplazamiento.x, y: dock.y + desplazamiento.y };

      let objetivo = dock;
      if (d) {
        const p = mapa.project(d.centroide);
        objetivo = limitar({ x: c.left + p.x + LADO.x, y: c.top + p.y + LADO.y }, caja);
      }

      const clave = d?.id ?? "dock";
      // Cambió el destino estando sobre el mapa: camina por el suelo desde donde está hasta la nueva zona.
      if (clave !== claveAnterior) {
        const sobreMapa = Math.hypot(desplazamiento.x, desplazamiento.y) > 4;
        tramo = null;
        if (d && sobreMapa) {
          const suelo = mapa.unproject([actual.x - c.left - LADO.x, actual.y - c.top - LADO.y]);
          const desde: [number, number] = [suelo.lng, suelo.lat];
          tramo = { desde, hasta: d, t0: t, ms: duracionTramoMs(distanciaM(desde, d.centroide)) };
          pegado = null;
        }
        claveAnterior = clave;
      }

      let punto = objetivo;
      let llegado = true;
      // Hacia dónde mira: en un tramo, hacia la medalla de destino (no hacia donde lo lleva la cámara).
      let haciaMeta: number | null = null;
      if (tramo) {
        const k = (t - tramo.t0) / tramo.ms;
        const p = mapa.project(interpolar(tramo.desde, tramo.hasta.centroide, suavizar(k)));
        punto = limitar({ x: c.left + p.x + LADO.x, y: c.top + p.y + LADO.y }, caja);
        haciaMeta = objetivo.x - punto.x;
        llegado = k >= 1;
        if (llegado) {
          punto = objetivo;
          pegado = clave;
          onLlegarRef.current(tramo.hasta);
          tramo = null;
        }
      } else if (pegado !== clave) {
        pegado = null;
        const lejos = Math.hypot(objetivo.x - actual.x, objetivo.y - actual.y);
        ({ punto, llegado } = avanzar(actual, objetivo, (VELOCIDAD_PX_S + lejos * 1.6) * dt));
        if (llegado) {
          pegado = clave;
          if (d) onLlegarRef.current(d);
        }
      }
      const dx = llegado ? 0 : (haciaMeta ?? punto.x - actual.x);
      desplazamiento = { x: punto.x - dock.x, y: punto.y - dock.y };
      el.style.translate = `${desplazamiento.x.toFixed(1)}px ${desplazamiento.y.toFixed(1)}px`;

      marcar("caminando", String(!llegado));
      if (Math.abs(dx) > 0.2) marcar("dir", dx < 0 ? "izq" : "der");
      else if (llegado) marcar("dir", "der"); // parado junto a la medalla, la mira
      marcar("enMapa", String(Math.hypot(desplazamiento.x, desplazamiento.y) > 4));

      cuadro = requestAnimationFrame(tick);
    };
    cuadro = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(cuadro);
      el.style.translate = "";
      delete el.dataset.caminando;
      delete el.dataset.dir;
      delete el.dataset.enMapa;
    };
  }, [raiz, mapa]);
}
