"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { CASOS_DEMO_TEXTOS } from "@/lib/agentes/casos-demo";
import type { AvisoChat } from "@/components/vivo/useAnalisisEnVivo";
import estilos from "./EntradaChat.module.css";

/** Nombre corto de cada caso de ejemplo; el texto que entra al campo es el exacto del caso. */
const ETIQUETA_EJEMPLO: Record<string, string> = {
  "zapateria-abierta": "Tienda de zapatos",
  "veterinaria-abierta": "Clínica veterinaria",
  "restaurante-metro": "Restaurante cerca del Metro",
  "restaurante-oficinas": "Restaurante para oficinas",
  "restaurante-barato": "Almuerzos para estudiantes",
};
const EJEMPLOS = [...CASOS_DEMO_TEXTOS].sort(
  (a, b) => Object.keys(ETIQUETA_EJEMPLO).indexOf(a.id) - Object.keys(ETIQUETA_EJEMPLO).indexOf(b.id),
);

export interface ContextoMicrofono {
  setTexto: (texto: string) => void;
  enviar: (texto: string) => void;
  deshabilitado: boolean;
}

export type SlotMicrofono = ReactNode | ((contexto: ContextoMicrofono) => ReactNode);

export interface EntradaChatProps {
  texto: string;
  onTextoChange: (texto: string) => void;
  onEnviar: (texto: string) => void;
  cargando: boolean;
  error: string | null;
  onReintentar?: () => void;
  slotMicrofono?: SlotMicrofono;
  /** Respuesta de UBI que no es un análisis: una pregunta o un rechazo, con el mensaje del usuario al que responde. */
  aviso?: AvisoChat | null;
  /** Ya hay un resultado y el usuario quiere cambiar algo: el campo pide el cambio, no el negocio. */
  refinando?: boolean;
  /** Con un resultado a la vista, en vez de ejemplos de otros negocios: cambios de un toque sobre esta búsqueda. */
  ajustes?: readonly { etiqueta: string; texto: string }[];
}

export function EntradaChat({
  texto,
  onTextoChange,
  onEnviar,
  cargando,
  error,
  onReintentar,
  slotMicrofono,
  aviso,
  refinando = false,
  ajustes,
}: EntradaChatProps) {
  const pregunta = aviso?.tipo === "pregunta";
  const campoRef = useRef<HTMLTextAreaElement>(null);
  // UBI pidió más contexto: el cursor queda en el campo para responder en el mismo chat.
  useEffect(() => {
    if (pregunta && !cargando) campoRef.current?.focus();
  }, [pregunta, cargando, aviso]);
  const vacio = texto.trim().length === 0;
  const microfono =
    typeof slotMicrofono === "function"
      ? slotMicrofono({ setTexto: onTextoChange, enviar: onEnviar, deshabilitado: cargando })
      : slotMicrofono;

  function alPresionarTecla(evento: KeyboardEvent<HTMLTextAreaElement>) {
    if (evento.key === "Enter" && !evento.shiftKey && !evento.nativeEvent.isComposing) {
      evento.preventDefault();
      if (!cargando && !vacio) onEnviar(texto);
    }
  }

  return (
    <form
      className={estilos.entrada}
      onSubmit={(evento) => {
        evento.preventDefault();
        if (!cargando && !vacio) onEnviar(texto);
      }}
    >
      {/* Con una pregunta pendiente, la burbuja de UBI hace de título y el campo es la respuesta. */}
      <label htmlFor="texto-negocio" className={pregunta ? "solo-lectores" : estilos.etiqueta}>
        {pregunta ? "Tu respuesta" : refinando ? "¿Qué quieres cambiar?" : "¿Qué negocio quieres abrir?"}
      </label>
      {aviso && !cargando ? (
        <div className={estilos.aviso} data-tipo={aviso.tipo} role="status">
          {aviso.citado ? <p className={estilos.avisoCitado}>«{aviso.citado}»</p> : null}
          <p className={estilos.avisoMensaje}>{aviso.mensaje}</p>
          {/* Sin respuestas predeterminadas: UBI pide más contexto y espera la respuesta escrita aquí mismo. */}
          {pregunta ? <p className={estilos.avisoAyuda}>Respóndele con tus palabras aquí abajo; UBI lo suma a lo que ya contaste.</p> : null}
        </div>
      ) : null}
      <textarea
        ref={campoRef}
        id="texto-negocio"
        className={estilos.textarea}
        value={texto}
        onChange={(evento) => onTextoChange(evento.target.value)}
        onKeyDown={alPresionarTecla}
        placeholder={
          pregunta
            ? "Escribe tu respuesta…"
            : refinando
              ? "Ej.: mejor en Santiago, con menos competencia y cerca del Metro."
              : "Ej.: Quiero abrir un local para familias jóvenes, con un arriendo de hasta 1,5 millones y al menos 50 m²."
        }
        rows={4}
        disabled={cargando}
      />
      <div className={estilos.acciones}>
        {microfono ? <div className={estilos.microfono}>{microfono}</div> : null}
        <button
          type="submit"
          className={estilos.enviar}
          disabled={cargando || vacio}
          title="Enter para enviar · Shift+Enter para salto de línea"
        >
          {cargando ? (
            <>
              <span className={estilos.spinner} aria-hidden />
              Analizando…
            </>
          ) : pregunta ? (
            "Responder"
          ) : refinando ? (
            "Actualizar búsqueda"
          ) : (
            "Analizar zonas"
          )}
        </button>
      </div>
      {pregunta ? null : ajustes ? (
        <div className={estilos.ejemplos} role="group" aria-label="Cambiar esta búsqueda">
          {ajustes.map((ajuste) => (
            <button key={ajuste.etiqueta} type="button" className={estilos.ejemplo} title={ajuste.texto} disabled={cargando} onClick={() => onEnviar(ajuste.texto)}>
              {ajuste.etiqueta}
            </button>
          ))}
        </div>
      ) : refinando ? null : (
      <div className={estilos.ejemplos} role="group" aria-label="Ejemplos para probar">
        {EJEMPLOS.map((caso) => (
          <button
            key={caso.id}
            type="button"
            className={estilos.ejemplo}
            title={caso.texto}
            disabled={cargando}
            aria-pressed={texto === caso.texto}
            onClick={() => onTextoChange(caso.texto)}
          >
            {ETIQUETA_EJEMPLO[caso.id] ?? caso.id}
          </button>
        ))}
      </div>
      )}
      {cargando ? (
        <p className="solo-lectores" role="status">
          Analizando zonas con el Plan Regulador y tus factores…
        </p>
      ) : null}
      {error ? (
        <div className={estilos.error} role="alert">
          <strong>No pudimos analizar tu consulta.</strong>
          <span>{error}</span>
          {onReintentar ? (
            <button type="button" className={estilos.reintentar} onClick={onReintentar}>
              Reintentar
            </button>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
