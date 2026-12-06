"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EtapaVivo, EventoVivo } from "@/lib/agentes/endpoint-stream";
import type { ComunaUBI } from "@/lib/comunas";
import { completarVectores } from "@/lib/compat-factores";
import type { Deliberacion, Perfil, ResultadoAnalisis } from "@/lib/types";
import { esEventoFinal, partirLineas } from "./ndjson";

export type ResultadoParcial = Omit<ResultadoAnalisis, "explicacion" | "deliberacion">;

/** El servidor manda solo los factores con peso de cada zona: aquí se completan con 0. */
function completarEvento(e: EventoVivo): EventoVivo {
  if (e.tipo === "ranking") return { ...e, resultado: completarVectores(e.resultado) };
  if (e.tipo === "resultado") return { ...e, resultado: completarVectores(e.resultado) };
  return e;
}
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

/**
 * Respuesta de UBI que no es un análisis: una pregunta (no sabe qué negocio es; el mensaje queda en el
 * historial y la respuesta se combina con él) o un rechazo (saludo, fuera de tema, fuera de alcance o
 * bloqueo de seguridad). Los textos los escribe el código del servidor, nunca el LLM.
 */
export interface AvisoChat {
  tipo: "pregunta" | "rechazo";
  mensaje: string;
  sugerencias: string[];
  /** El mensaje del usuario al que responde. */
  citado: string;
}

const VACIO: EstadoEnVivo = { etapa: null, perfil: null, parcial: null, zonasPorAnalizar: null, comunas: [], inicio: null, finEstimado: null };
const MAX_HISTORIAL = 5;

export interface OpcionesEnVivo {
  /** `historial` son los mensajes de la búsqueda hasta este resultado, con `texto` al final. */
  onResultado: (resultado: ResultadoAnalisis, texto: string, historial: string[]) => void;
  /** Llega el ranking (antes de los textos): momento de quitar el resultado anterior. */
  onParcial?: (parcial: ResultadoParcial) => void;
  /** La Deliberación llegó después del resultado (ver `deliberando`). */
  onDeliberacion?: (deliberacion: Deliberacion) => void;
}

interface CuerpoError {
  error?: unknown;
  mensaje?: unknown;
  pregunta?: { mensaje?: unknown; sugerencias?: unknown };
}

async function leerCuerpo(respuesta: Response): Promise<CuerpoError> {
  try {
    return (await respuesta.json()) as CuerpoError;
  } catch {
    return {};
  }
}

function describirError(cuerpo: CuerpoError, status: number): string {
  if (typeof cuerpo.mensaje === "string") return cuerpo.mensaje;
  if (typeof cuerpo.error === "string") return cuerpo.error;
  return `El servidor respondió con el código ${status}.`;
}

/** Un 422 no es un error: el servidor pregunta qué negocio es o explica por qué no analiza el texto. */
function avisoDe422(cuerpo: CuerpoError, citado: string): AvisoChat | null {
  const p = cuerpo.pregunta;
  if (p && typeof p.mensaje === "string") {
    const sugerencias = Array.isArray(p.sugerencias) ? p.sugerencias.filter((x): x is string => typeof x === "string") : [];
    return { tipo: "pregunta", mensaje: p.mensaje, sugerencias, citado };
  }
  return typeof cuerpo.error === "string" ? { tipo: "rechazo", mensaje: cuerpo.error, sugerencias: [], citado } : null;
}

/**
 * Análisis en vivo contra POST /api/analizar/stream. Cada mensaje después de un resultado refina la
 * búsqueda: se envía con los mensajes anteriores (`historial`) y el Intérprete los combina.
 */
export function useAnalisisEnVivo({ onResultado, onParcial, onDeliberacion }: OpcionesEnVivo) {
  const [vivo, setVivo] = useState<EstadoEnVivo>(VACIO);
  const [historial, setHistorial] = useState<string[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<AvisoChat | null>(null);
  /** El resultado ya está a la vista y la Deliberación del top todavía no llega. */
  const [deliberando, setDeliberando] = useState(false);
  const controladorRef = useRef<AbortController | null>(null);
  const historialRef = useRef<string[]>([]);

  // Al cargar la página se calienta el servidor (GET en la misma ruta del análisis): mientras el
  // usuario escribe, la instancia carga los datos y la primera búsqueda no paga el arranque en frío.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("planB")) return; // UI sin backend
    fetch("/api/analizar/stream").catch(() => {});
  }, []);
  const onResultadoRef = useRef(onResultado);
  onResultadoRef.current = onResultado;
  const onParcialRef = useRef(onParcial);
  onParcialRef.current = onParcial;
  const onDeliberacionRef = useRef(onDeliberacion);
  onDeliberacionRef.current = onDeliberacion;

  const enviar = useCallback(async (entrada: string) => {
    const texto = entrada.trim();
    if (!texto) return;
    controladorRef.current?.abort();
    const controlador = new AbortController();
    controladorRef.current = controlador;
    const previos = historialRef.current.slice(-MAX_HISTORIAL);
    setCargando(true);
    setError(null);
    setAviso(null);
    setDeliberando(false);
    const inicio = Date.now();
    setVivo({ ...VACIO, etapa: "interprete", inicio, finEstimado: inicio + 8000 });

    // El mensaje queda en el historial: tras un resultado (refinar) o tras una pregunta (la respuesta se combina con él).
    const guardarEnHistorial = () => {
      historialRef.current = [...previos, texto].slice(-MAX_HISTORIAL - 1);
      setHistorial(historialRef.current);
    };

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
          guardarEnHistorial();
          setVivo((v) => ({ ...v, etapa: "listo", finEstimado: ahora }));
          setDeliberando(e.deliberacionPendiente === true);
          setCargando(false); // con la Deliberación pendiente el stream sigue abierto, pero ya se puede refinar
          onResultadoRef.current(e.resultado, texto, historialRef.current);
          break;
        }
        case "deliberacion":
          setDeliberando(false);
          if (e.deliberacion) onDeliberacionRef.current?.(e.deliberacion);
          break;
        case "pregunta":
          guardarEnHistorial();
          setVivo(VACIO);
          setAviso({ tipo: "pregunta", mensaje: e.mensaje, sugerencias: e.sugerencias, citado: texto });
          break;
        case "error":
          // Si no viene un resultado del plan B detrás, el error es el final del stream.
          if (!e.planB) setVivo(VACIO);
          if (e.bloqueado) setAviso({ tipo: "rechazo", mensaje: e.mensaje, sugerencias: [], citado: texto });
          else setError(e.mensaje);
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
      if (respuesta.status === 422) {
        const cuerpo = await leerCuerpo(respuesta);
        const avisoServidor = avisoDe422(cuerpo, texto);
        if (avisoServidor) {
          if (avisoServidor.tipo === "pregunta") guardarEnHistorial();
          setVivo(VACIO);
          setAviso(avisoServidor);
          return;
        }
        throw new Error(describirError(cuerpo, respuesta.status));
      }
      if (!respuesta.ok || !respuesta.body) throw new Error(describirError(await leerCuerpo(respuesta), respuesta.status));
      const lector = respuesta.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      let terminado = false;
      let conResultado = false;
      while (!terminado) {
        const { value, done } = await lector.read();
        if (done) break;
        const { lineas, resto } = partirLineas(buffer + value);
        buffer = resto;
        for (const linea of lineas) {
          const evento = completarEvento(JSON.parse(linea) as EventoVivo);
          aplicar(evento, texto);
          if (evento.tipo === "resultado") conResultado = true;
          if (esEventoFinal(evento)) terminado = true;
        }
      }
      // Si el corte llega después del resultado, solo falta la Deliberación: el análisis ya está a la vista.
      if (!terminado && conResultado) setDeliberando(false);
      else if (!terminado) throw new Error("El análisis se cortó antes de terminar. Inténtalo otra vez.");
    } catch (e) {
      if (controlador.signal.aborted) return;
      setDeliberando(false);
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
    setAviso(null);
    setCargando(false);
    setDeliberando(false);
  }, []);

  /** Retoma una búsqueda guardada (vuelta de la reserva): lo que se escriba después la refina. */
  const retomar = useCallback((mensajes: string[]) => {
    historialRef.current = mensajes.slice(-MAX_HISTORIAL - 1);
    setHistorial(historialRef.current);
  }, []);

  return { vivo, historial, cargando, error, aviso, deliberando, enviar, nuevaBusqueda, retomar };
}
