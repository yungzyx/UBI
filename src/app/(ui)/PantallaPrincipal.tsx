"use client";

import { MotionConfig } from "motion/react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EntradaChat, type SlotMicrofono } from "@/components/chat/EntradaChat";
import { usePinturaFactores } from "@/components/mapa/usePinturaFactores";
import { PerfilInterpretado } from "@/components/perfil/PerfilInterpretado";
import type { InfoZona } from "@/components/porque/modelo";
import { PanelPorque } from "@/components/porque/PanelPorque";
import { TarjetaVeto, useSecuenciaVeto } from "@/components/veto/SecuenciaVeto";
import { BotonMicrofono } from "@/components/voz";
import type { MultiPolygon, Polygon } from "geojson";
import type { ResultadoAnalisis } from "@/lib/types";
import { SlotMarketplace } from "./SlotMarketplace";
import estilos from "./PantallaPrincipal.module.css";

const MapaZonas = dynamic(() => import("@/components/mapa/MapaZonas"), {
  ssr: false,
  loading: () => <div className={estilos.mapaCargando}>Cargando mapa…</div>,
});

export interface PantallaPrincipalProps {
  contornoComuna?: Polygon | MultiPolygon;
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

async function describirError(respuesta: Response): Promise<string> {
  try {
    const cuerpo: unknown = await respuesta.json();
    if (cuerpo && typeof cuerpo === "object") {
      const { error, mensaje } = cuerpo as { error?: unknown; mensaje?: unknown };
      if (typeof mensaje === "string") return mensaje;
      if (typeof error === "string") return error;
    }
  } catch {}
  return `El servidor respondió con el código ${respuesta.status}.`;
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

export function PantallaPrincipal({ contornoComuna, slotMicrofono = microfonoPorDefecto }: PantallaPrincipalProps) {
  const [texto, setTexto] = useState("");
  const [resultado, setResultado] = useState<ResultadoAnalisis | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [zonasLocales, setZonasLocales] = useState<string[] | null>(null);
  const ultimoIntentoRef = useRef("");
  const controladorRef = useRef<AbortController | null>(null);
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

  const enviar = useCallback(async (entrada: string) => {
    const limpio = entrada.trim();
    if (!limpio) return;
    ultimoIntentoRef.current = limpio;
    controladorRef.current?.abort();
    const controlador = new AbortController();
    controladorRef.current = controlador;
    setCargando(true);
    setError(null);
    try {
      const respuesta = await fetch("/api/analizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: limpio }),
        signal: controlador.signal,
      });
      if (!respuesta.ok) throw new Error(await describirError(respuesta));
      const datos: unknown = await respuesta.json();
      if (!esResultadoAnalisis(datos)) throw new Error("La respuesta del análisis no tiene el formato esperado.");
      setResultado(datos);
      setSeleccion(datos.top[0]?.zona ?? datos.todas[0]?.zona ?? null);
      setZonasLocales(null);
      guardarSesion(limpio, datos);
    } catch (e) {
      if (controlador.signal.aborted) return;
      const mensaje =
        e instanceof TypeError
          ? "No hay conexión con el servidor. Revisa tu red e inténtalo otra vez."
          : e instanceof Error
            ? e.message
            : "Ocurrió un error inesperado.";
      setError(mensaje);
    } finally {
      if (controladorRef.current === controlador) setCargando(false);
    }
  }, []);

  useEffect(() => {
    const guardado = leerSesion();
    if (!guardado) return;
    setTexto(guardado.texto);
    setResultado(guardado.resultado);
    setSeleccion(guardado.resultado.top[0]?.zona ?? guardado.resultado.todas[0]?.zona ?? null);
  }, []);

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
            <span className={estilos.lema}>Dónde instalar tu negocio, con el Plan Regulador primero</span>
          </header>
          <EntradaChat
            texto={texto}
            onTextoChange={setTexto}
            onEnviar={alEnviar}
            cargando={cargando}
            error={error}
            onReintentar={reintentar}
            slotMicrofono={slotMicrofono}
          />
          <PerfilInterpretado perfil={resultado?.perfil ?? null} cargando={cargando} />
        </aside>
        {/* El mapa es la capa base y ocupa toda la pantalla. */}
        <section className={estilos.capaMapa}>
          <MapaZonas
            contornoComuna={contornoComuna}
            resultado={resultado}
            seleccion={seleccion}
            onSeleccionar={setSeleccion}
            cargando={cargando}
            veto={estadoVeto}
            pintura={pintura.paso}
            onSaltarPintura={pintura.saltar}
          />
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
        <aside className={estilos.rielDer} data-riel="der">
          <PanelPorque
            resultado={resultado}
            infoZonas={infoZonas}
            seleccion={seleccion}
            onSeleccionar={setSeleccion}
            onVerLocales={setZonasLocales}
            cargando={cargando}
          />
        </aside>
      </main>
    </MotionConfig>
  );
}
