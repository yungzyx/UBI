"use client";

import { AnimatePresence, MotionConfig } from "motion/react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AJUSTES_RAPIDOS, mensajeOtraComuna, otrasComunas } from "@/components/chat/ajustar";
import { EntradaChat, type SlotMicrofono } from "@/components/chat/EntradaChat";
import { Mascota } from "@/components/mascota/Mascota";
import { paradasDe } from "@/components/mascota/paseo";
import { PerfilInterpretado } from "@/components/perfil/PerfilInterpretado";
import type { InfoZona } from "@/components/porque/modelo";
import { PanelPorque } from "@/components/porque/PanelPorque";
import { Icono } from "@/components/ui/Icono";
import { BotonMicrofono } from "@/components/voz";
import { BarraEtapas } from "@/components/vivo/BarraEtapas";
import { TarjetaComparacion } from "@/components/vivo/TarjetaComparacion";
import { useAnalisisEnVivo } from "@/components/vivo/useAnalisisEnVivo";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import type { ContornoComuna } from "@/components/mapa/MapaZonas";
import type { Deliberacion, ResultadoAnalisis } from "@/lib/types";
import type { Map as MapaMapLibre } from "maplibre-gl";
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

function guardarSesion(texto: string, resultado: ResultadoAnalisis, historial: string[]) {
  try {
    sessionStorage.setItem(CLAVE_SESION, JSON.stringify({ texto, resultado, historial }));
  } catch {
    try {
      sessionStorage.removeItem(CLAVE_SESION);
    } catch {}
  }
}

function leerSesion(): { texto: string; resultado: ResultadoAnalisis; historial: string[] } | null {
  try {
    const guardado: unknown = JSON.parse(sessionStorage.getItem(CLAVE_SESION) ?? "null");
    if (!guardado || typeof guardado !== "object") return null;
    const { texto, resultado, historial } = guardado as { texto?: unknown; resultado?: unknown; historial?: unknown };
    if (typeof texto !== "string" || !esResultadoAnalisis(resultado)) return null;
    const mensajes = Array.isArray(historial) ? historial.filter((m): m is string => typeof m === "string") : [];
    return { texto, resultado, historial: mensajes.length ? mensajes : [texto] };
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
  // «Ajustar búsqueda»: el chat pide qué cambiar en vez de qué negocio abrir.
  const [ajustando, setAjustando] = useState(false);
  const ultimoIntentoRef = useRef("");
  // Ubi, la mascota, camina sobre el mapa hasta las zonas con medalla.
  const [mapa, setMapa] = useState<MapaMapLibre | null>(null);

  // Análisis en vivo (POST /api/analizar/stream): etapas, tiempo estimado y refinar con historial.
  // Se limpia desde el evento (no con un efecto sobre vivo.parcial): si ranking y resultado llegan en
  // el mismo trozo del stream, React los agrupa y un efecto borraría el resultado recién llegado.
  const limpiarResultado = useCallback(() => setResultado(null), []);
  const alResultado = useCallback((datos: ResultadoAnalisis, enviado: string, mensajes: string[]) => {
    setResultado(datos);
    setSeleccion(datos.top[0]?.zona ?? null);
    setZonasLocales(null);
    setVerComparacion(true);
    // Tras un ajuste, el chat queda vacío y listo para el siguiente cambio; el primer pedido queda a la vista.
    const ajuste = mensajes.length > 1;
    setAjustando(ajuste);
    if (ajuste) setTexto("");
    guardarSesion(enviado, datos, mensajes);
    enviadoRef.current = { texto: enviado, historial: mensajes };
  }, []);
  // La Deliberación puede llegar después del resultado: se suma al que está a la vista.
  const enviadoRef = useRef<{ texto: string; historial: string[] } | null>(null);
  const alDeliberacion = useCallback((deliberacion: Deliberacion) => {
    setResultado((r) => (r ? { ...r, deliberacion } : r));
  }, []);
  // La Deliberación tardía también queda en la sesión guardada.
  useEffect(() => {
    const enviado = enviadoRef.current;
    if (resultado?.deliberacion && enviado) guardarSesion(enviado.texto, resultado, enviado.historial);
  }, [resultado]);
  const { vivo, historial, cargando, error, aviso, deliberando, enviar: enviarEnVivo, nuevaBusqueda, retomar } = useAnalisisEnVivo({
    onResultado: alResultado,
    onParcial: limpiarResultado,
    onDeliberacion: alDeliberacion,
  });

  // Con resultado, el mapa muestra solo el top 3 elegible por el Plan Regulador, como medallas, y
  // remarca sus comunas: sin mapa de calor, sin pintura por departamento ni zonas descartadas.

  const paradas = useMemo(() => paradasDe(resultado), [resultado]);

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
    setAjustando(false);
    try {
      sessionStorage.removeItem(CLAVE_SESION); // si no, al recargar volvería la búsqueda que se acaba de borrar
    } catch {}
  }, [nuevaBusqueda]);

  // El campo queda vacío y con el cursor: lo que se escriba se suma a lo ya pedido (va con el historial).
  const ajustar = useCallback(() => {
    setAjustando(true);
    setTexto("");
    document.getElementById("texto-negocio")?.focus();
  }, []);

  useEffect(() => {
    const guardado = leerSesion();
    if (!guardado) return;
    const ajuste = guardado.historial.length > 1;
    setTexto(ajuste ? "" : guardado.texto);
    setAjustando(ajuste);
    setResultado(guardado.resultado);
    setSeleccion(guardado.resultado.top[0]?.zona ?? null);
    retomar(guardado.historial); // para poder seguir ajustando la búsqueda al volver de la reserva
  }, [retomar]);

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
          <header className={estilos.cabecera}>
            <div className={estilos.marca}>
              {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático de la marca, no necesita optimización. */}
              <img className={estilos.logo} src="/marca/ubi-logo-claro.svg" alt="UBI" width={48} height={30} />
            </div>
            {historial.length > 0 || resultado || aviso ? (
              <button
                type="button"
                className={estilos.reiniciar}
                onClick={empezarDeNuevo}
                aria-label="Reiniciar búsqueda"
                title="Reiniciar búsqueda"
              >
                <Icono nombre="repetir" />
              </button>
            ) : null}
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
            refinando={ajustando}
            ajustes={resultado ? AJUSTES_RAPIDOS : undefined}
          />
          {/* Con un resultado a la vista se puede seguir iterando: otra comuna de un toque o un cambio escrito. */}
          {resultado && !cargando ? (
            <section className={estilos.ajustar} aria-label="Seguir ajustando la búsqueda">
              <button type="button" className={estilos.ajustarBoton} onClick={ajustar} aria-pressed={ajustando}>
                Ajustar búsqueda
                <Icono nombre="flecha" />
              </button>
              <div className={estilos.otrasComunas} role="group" aria-label="Probar en otra comuna">
                <span>Probar en</span>
                {otrasComunas(resultado.top[0]?.zona).map((comuna) => (
                  <button key={comuna.id} type="button" onClick={() => alEnviar(mensajeOtraComuna(comuna.nombre))}>
                    {comuna.nombre}
                  </button>
                ))}
              </div>
            </section>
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
            revelado={cargando ? vivo.parcial : null}
            enVivo={cargando && vivo.etapa !== null}
            onMapa={setMapa}
          />
          <BarraEtapas vivo={vivo} visible={cargando} />
          <AnimatePresence>
            {resultado?.comparacion && verComparacion && !cargando && !zonasLocales ? (
              <TarjetaComparacion
                key="comparacion"
                comparacion={resultado.comparacion}
                nombreZona={(id) => infoZonas[id]?.nombre ?? id}
                onVer={setSeleccion}
                onCerrar={() => setVerComparacion(false)}
              />
            ) : null}
          </AnimatePresence>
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
        {/* Ubi, la mascota: vive en su dock bajo el riel izquierdo, reacciona al análisis y camina por el mapa
            hasta la zona elegida del top (con el marketplace abierto se queda en casa). */}
        <Mascota
          cargando={cargando}
          error={Boolean(error)}
          aviso={aviso?.tipo ?? null}
          resultado={resultado}
          mapa={mapa}
          paradas={paradas}
          seleccion={seleccion}
          enCasa={Boolean(zonasLocales)}
        />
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
