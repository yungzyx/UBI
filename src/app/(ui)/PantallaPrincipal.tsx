"use client";

import { AnimatePresence, MotionConfig } from "motion/react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EntradaChat, type SlotMicrofono } from "@/components/chat/EntradaChat";
import { usePinturaFactores } from "@/components/mapa/usePinturaFactores";
import { PerfilInterpretado } from "@/components/perfil/PerfilInterpretado";
import type { InfoZona } from "@/components/porque/modelo";
import { PanelPorque } from "@/components/porque/PanelPorque";
import { TarjetaVeto, useSecuenciaVeto } from "@/components/veto/SecuenciaVeto";
import { BotonMicrofono } from "@/components/voz";
import { BarraEtapas } from "@/components/vivo/BarraEtapas";
import { TarjetaComparacion } from "@/components/vivo/TarjetaComparacion";
import { useAnalisisEnVivo } from "@/components/vivo/useAnalisisEnVivo";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import type { ContornoComuna } from "@/components/mapa/MapaZonas";
import type { Deliberacion, ResultadoAnalisis } from "@/lib/types";
import { SlotMarketplace } from "./SlotMarketplace";

export type { ContornoComuna };
import estilos from "./PantallaPrincipal.module.css";

const MapaZonas = dynamic(() => import("@/components/mapa/MapaZonas"), {
  ssr: false,
  loading: () => <div className={estilos.mapaCargando}>Cargando mapa…</div>,
});

export interface PantallaPrincipalProps {
  /** Contorno de cada comuna cargada: el mapa parte mostrando toda la región. */
  contornos?: FeatureCollection<Polygon | MultiPolygon, ContornoComuna>;
  slotMicrofono?: SlotMicrofono;
}

function esResultadoAnalisis(valor: unknown): valor is ResultadoAnalisis {
  if (typeof valor !== "object" || valor === null) return false;
  const r = valor as Record<string, unknown>;
  const explicacion = r.explicacion as Record<string, unknown> | undefined;
  return (
    typeof r.perfil === "object" &&
    r.perfil !== null &&
    Array.isArray(r.top) &&
    Array.isArray(r.todas) &&
    Array.isArray(r.descartadas) &&
    Array.isArray(r.zonas) &&
    typeof explicacion === "object" &&
    explicacion !== null &&
    Array.isArray(explicacion.porZona)
  );
}

// El último análisis sobrevive a la ida y vuelta a la reserva. Si el navegador no deja guardar, no pasa nada.
const CLAVE_SESION = "ubi:ultimo-analisis";

function guardarSesion(texto: string, resultado: ResultadoAnalisis) {
  try {
    sessionStorage.setItem(CLAVE_SESION, JSON.stringify({ texto, resultado }));
  } catch {
    try {
      sessionStorage.removeItem(CLAVE_SESION);
    } catch {}
  }
}

function leerSesion(): { texto: string; resultado: ResultadoAnalisis } | null {
  try {
    const guardado: unknown = JSON.parse(sessionStorage.getItem(CLAVE_SESION) ?? "null");
    if (!guardado || typeof guardado !== "object") return null;
    const { texto, resultado } = guardado as { texto?: unknown; resultado?: unknown };
    return typeof texto === "string" && esResultadoAnalisis(resultado) ? { texto, resultado } : null;
  } catch {
    return null;
  }
}

const microfonoPorDefecto: SlotMicrofono = ({ setTexto, enviar, deshabilitado }) => (
  <BotonMicrofono
    deshabilitado={deshabilitado}
    onTranscripcion={(t) => {
      setTexto(t);
      enviar(t);
    }}
  />
);

export function PantallaPrincipal({ contornos, slotMicrofono = microfonoPorDefecto }: PantallaPrincipalProps) {
  const [texto, setTexto] = useState("");
  const [resultado, setResultado] = useState<ResultadoAnalisis | null>(null);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [zonasLocales, setZonasLocales] = useState<string[] | null>(null);
  const [verComparacion, setVerComparacion] = useState(true);
  const ultimoIntentoRef = useRef("");

  // Análisis en vivo (POST /api/analizar/stream): etapas, tiempo estimado y refinar con historial.
  // Se limpia desde el evento (no con un efecto sobre vivo.parcial): si ranking y resultado llegan en
  // el mismo trozo del stream, React los agrupa y un efecto borraría el resultado recién llegado.
  const limpiarResultado = useCallback(() => setResultado(null), []);
  const alResultado = useCallback((datos: ResultadoAnalisis, enviado: string) => {
    setResultado(datos);
    setSeleccion(datos.top[0]?.zona ?? datos.todas[0]?.zona ?? null);
    setZonasLocales(null);
    setVerComparacion(true);
    guardarSesion(enviado, datos);
    enviadoRef.current = enviado;
  }, []);
  // La Deliberación puede llegar después del resultado: se suma al que está a la vista.
  const enviadoRef = useRef("");
  const alDeliberacion = useCallback((deliberacion: Deliberacion) => {
    setResultado((r) => (r ? { ...r, deliberacion } : r));
  }, []);
  // La Deliberación tardía también queda en la sesión guardada.
  useEffect(() => {
    if (resultado?.deliberacion && enviadoRef.current) guardarSesion(enviadoRef.current, resultado);
  }, [resultado]);
  const { vivo, historial, cargando, error, aviso, deliberando, enviar: enviarEnVivo, nuevaBusqueda } = useAnalisisEnVivo({
    onResultado: alResultado,
    onParcial: limpiarResultado,
    onDeliberacion: alDeliberacion,
  });

  // El mapa se pinta departamento por departamento y recién después parte la secuencia del veto.
  const pintura = usePinturaFactores(resultado);
  const secuenciaVeto = useSecuenciaVeto(resultado, pintura.terminada);
  // Mientras se pinta, el veto no se muestra (ni siquiera el estado final de la corrida anterior).
  const estadoVeto = pintura.terminada ? secuenciaVeto.estado : null;

  const infoZonas = useMemo(() => {
    const info: Record<string, InfoZona> = {};
    for (const zona of resultado?.zonas ?? [])
      info[zona.id] = { nombre: zona.nombre ?? zona.id, zonaPRC: zona.zonaPRC };
    return info;
  }, [resultado]);

  const enviar = useCallback(
    async (entrada: string) => {
      const limpio = entrada.trim();
      if (!limpio) return;
      ultimoIntentoRef.current = limpio;
      await enviarEnVivo(limpio);
    },
    [enviarEnVivo],
  );

  const empezarDeNuevo = useCallback(() => {
    nuevaBusqueda();
    setResultado(null);
    setSeleccion(null);
    setZonasLocales(null);
    setTexto("");
  }, [nuevaBusqueda]);

  useEffect(() => {
    const guardado = leerSesion();
    if (!guardado) return;
    setTexto(guardado.texto);
    setResultado(guardado.resultado);
    setSeleccion(guardado.resultado.top[0]?.zona ?? guardado.resultado.todas[0]?.zona ?? null);
  }, []);

  // UBI preguntó qué negocio es: el campo queda vacío para la respuesta (el mensaje ya está en el historial).
  useEffect(() => {
    if (aviso?.tipo === "pregunta") setTexto("");
  }, [aviso]);

  const reintentar = useCallback(() => {
    void enviar(ultimoIntentoRef.current || texto);
  }, [enviar, texto]);

  const alEnviar = useCallback(
    (entrada: string) => {
      setTexto(entrada);
      void enviar(entrada);
    },
    [enviar],
  );

  return (
    <MotionConfig reducedMotion="user">
      <main className={estilos.pantalla}>
        {/* Riel izquierdo: islas de vidrio flotando sobre el mapa. */}
        <aside className={estilos.rielIzq} data-riel="izq">
          <header className={estilos.marca}>
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático de la marca, no necesita optimización. */}
            <img className={estilos.logo} src="/marca/ubi-logo-claro.svg" alt="UBI" width={48} height={30} />
          </header>
          <EntradaChat
            texto={texto}
            onTextoChange={setTexto}
            onEnviar={alEnviar}
            cargando={cargando}
            error={error}
            onReintentar={reintentar}
            slotMicrofono={slotMicrofono}
            aviso={aviso}
          />
          {historial.length > 0 ? (
            <div className={estilos.refinar}>
              <span>
                {resultado ? "Refinando tu búsqueda" : "Tu búsqueda"} · {historial.length}{" "}
                {historial.length === 1 ? "mensaje" : "mensajes"}
              </span>
              <button type="button" onClick={empezarDeNuevo}>
                Nueva búsqueda
              </button>
            </div>
          ) : null}
          <PerfilInterpretado perfil={resultado?.perfil ?? vivo.perfil ?? null} cargando={cargando && !vivo.perfil} />
        </aside>
        {/* El mapa es la capa base y ocupa toda la pantalla. */}
        <section className={estilos.capaMapa}>
          <MapaZonas
            contornos={contornos}
            resultado={resultado}
            seleccion={seleccion}
            onSeleccionar={setSeleccion}
            cargando={cargando && !vivo.etapa}
            veto={estadoVeto}
            pintura={pintura.paso}
            onSaltarPintura={pintura.saltar}
            revelado={cargando ? vivo.parcial : null}
            enVivo={cargando && vivo.etapa !== null}
          />
          <BarraEtapas vivo={vivo} visible={cargando} />
          <AnimatePresence>
            {resultado?.comparacion && verComparacion && !cargando ? (
              <TarjetaComparacion
                key="comparacion"
                comparacion={resultado.comparacion}
                nombreZona={(id) => infoZonas[id]?.nombre ?? id}
                onVer={setSeleccion}
                onCerrar={() => setVerComparacion(false)}
              />
            ) : null}
          </AnimatePresence>
          {resultado && secuenciaVeto.descartada && estadoVeto && !secuenciaVeto.cerrada ? (
            <TarjetaVeto
              resultado={resultado}
              descartada={secuenciaVeto.descartada}
              fase={estadoVeto.fase}
              tarjetaRef={secuenciaVeto.tarjetaRef}
              onRepetir={secuenciaVeto.repetir}
              onCerrar={secuenciaVeto.cerrar}
              onVerDetalle={setSeleccion}
            />
          ) : null}
          {zonasLocales && resultado ? (
            <SlotMarketplace
              zonaIds={zonasLocales}
              giro={resultado.perfil.factores.giroNormativa ?? resultado.perfil.giro}
              perfil={resultado.perfil}
              infoZonas={infoZonas}
              alternativas={resultado.top.map((z) => ({ id: z.zona, nombre: infoZonas[z.zona]?.nombre }))}
              onCerrar={() => setZonasLocales(null)}
            />
          ) : null}
        </section>
        {/* Riel derecho: una sola hoja de vidrio con el análisis. */}
        <aside className={estilos.rielDer} data-riel="der" data-vacio={!resultado && !cargando}>
          <PanelPorque
            resultado={resultado}
            infoZonas={infoZonas}
            seleccion={seleccion}
            onSeleccionar={setSeleccion}
            onVerLocales={setZonasLocales}
            cargando={cargando}
            deliberando={deliberando}
          />
        </aside>
      </main>
    </MotionConfig>
  );
}
