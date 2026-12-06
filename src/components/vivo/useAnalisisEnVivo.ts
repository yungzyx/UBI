"use client";

import { useCallback, useRef, useState } from "react";
import type { EtapaVivo, EventoVivo } from "@/lib/agentes/endpoint-stream";
import type { ComunaUBI } from "@/lib/comunas";
import type { Perfil, ResultadoAnalisis } from "@/lib/types";
import { partirLineas } from "./ndjson";

export type ResultadoParcial = Omit<ResultadoAnalisis, "explicacion" | "deliberacion">;
export type EtapaUI = EtapaVivo | "listo";

export interface EstadoEnVivo {
  etapa: EtapaUI | null;
  perfil: Perfil | null;
  parcial: ResultadoParcial | null;
  zonasPorAnalizar: number | null;
  comunas: ComunaUBI[];
  /** Instantes (Date.now) del inicio y del fin estimado; el fin se recalibra con cada etapa. */
  inicio: number | null;
  finEstimado: number | null;
}

const VACIO: EstadoEnVivo = { etapa: null, perfil: null, parcial: null, zonasPorAnalizar: null, comunas: [], inicio: null, finEstimado: null };
const MAX_HISTORIAL = 5;

export interface OpcionesEnVivo {
  onResultado: (resultado: ResultadoAnalisis, texto: string) => void;
  /** Llega el ranking (antes de los textos): momento de quitar el resultado anterior. */
  onParcial?: (parcial: ResultadoParcial) => void;
}

async function describirError(respuesta: Response): Promise<string> {
  try {
    const cuerpo = (await respuesta.json()) as { error?: unknown; mensaje?: unknown };
    if (typeof cuerpo.mensaje === "string") return cuerpo.mensaje;
    if (typeof cuerpo.error === "string") return cuerpo.error;
  } catch {}
  return `El servidor respondió con el código ${respuesta.status}.`;
}

/**
 * Análisis en vivo contra POST /api/analizar/stream. Cada mensaje después de un resultado refina la
 * búsqueda: se envía con los mensajes anteriores (`historial`) y el Intérprete los combina.
 */
export function useAnalisisEnVivo({ onResultado, onParcial }: OpcionesEnVivo) {
  const [vivo, setVivo] = useState<EstadoEnVivo>(VACIO);
  const [historial, setHistorial] = useState<string[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controladorRef = useRef<AbortController | null>(null);
  const historialRef = useRef<string[]>([]);
  const onResultadoRef = useRef(onResultado);
  onResultadoRef.current = onResultado;
  const onParcialRef = useRef(onParcial);
  onParcialRef.current = onParcial;

  const enviar = useCallback(async (entrada: string) => {
    const texto = entrada.trim();
    if (!texto) return;
    controladorRef.current?.abort();
    const controlador = new AbortController();
    controladorRef.current = controlador;
    const previos = historialRef.current.slice(-MAX_HISTORIAL);
    setCargando(true);
    setError(null);
    const inicio = Date.now();
    setVivo({ ...VACIO, etapa: "interprete", inicio, finEstimado: inicio + 8000 });

    const aplicar = (e: EventoVivo, texto: string) => {
      const ahora = Date.now();
      switch (e.tipo) {
        case "inicio":
          setVivo((v) => ({ ...v, finEstimado: ahora + e.estimacionMs }));
          break;
        case "perfil":
          setVivo((v) => ({
            ...v,
            etapa: "motor",
            perfil: e.perfil,
            zonasPorAnalizar: e.zonasPorAnalizar,
            comunas: e.comunas,
            finEstimado: ahora + e.estimacionRestanteMs,
          }));
          break;
        case "ranking":
          setVivo((v) => ({ ...v, etapa: "textos", parcial: e.resultado, finEstimado: ahora + e.estimacionRestanteMs }));
          onParcialRef.current?.(e.resultado);
          break;
        case "resultado": {
          historialRef.current = [...previos, texto].slice(-MAX_HISTORIAL - 1);
          setHistorial(historialRef.current);
          setVivo((v) => ({ ...v, etapa: "listo", finEstimado: ahora }));
          onResultadoRef.current(e.resultado, texto);
          break;
        }
        case "error":
          setError(e.mensaje);
          break;
      }
    };

    try {
      // `/?planB=1` en la página fuerza el plan B también en el stream (para trabajar la UI sin backend).
      const planB = new URLSearchParams(window.location.search).get("planB");
      const ruta = planB ? `/api/analizar/stream?planB=${encodeURIComponent(planB)}` : "/api/analizar/stream";
      const respuesta = await fetch(ruta, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(previos.length ? { texto, historial: previos } : { texto }),
        signal: controlador.signal,
      });
      if (!respuesta.ok || !respuesta.body) throw new Error(await describirError(respuesta));
      const lector = respuesta.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      let terminado = false;
      while (!terminado) {
        const { value, done } = await lector.read();
        if (done) break;
        const { lineas, resto } = partirLineas(buffer + value);
        buffer = resto;
        for (const linea of lineas) {
          const evento = JSON.parse(linea) as EventoVivo;
          aplicar(evento, texto);
          if (evento.tipo === "resultado") terminado = true;
        }
      }
      if (!terminado) throw new Error("El análisis se cortó antes de terminar. Inténtalo otra vez.");
    } catch (e) {
      if (controlador.signal.aborted) return;
      setVivo(VACIO);
      setError(
        e instanceof TypeError
          ? "No hay conexión con el servidor. Revisa tu red e inténtalo otra vez."
          : e instanceof Error
            ? e.message
            : "Ocurrió un error inesperado.",
      );
    } finally {
      if (controladorRef.current === controlador) setCargando(false);
    }
  }, []);

  const nuevaBusqueda = useCallback(() => {
    controladorRef.current?.abort();
    historialRef.current = [];
    setHistorial([]);
    setVivo(VACIO);
    setError(null);
    setCargando(false);
  }, []);

  return { vivo, historial, cargando, error, enviar, nuevaBusqueda };
}
