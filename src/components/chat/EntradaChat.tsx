"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { CASOS_DEMO_TEXTOS } from "@/lib/agentes/casos-demo";
import type { AvisoChat } from "@/components/vivo/useAnalisisEnVivo";
import estilos from "./EntradaChat.module.css";

/** Nombre corto de cada caso de ejemplo; el texto que entra al campo es el exacto del caso. */
const ETIQUETA_EJEMPLO: Record<string, string> = {
  "zapateria-abierta": "Tienda de zapatos",
  "veterinaria-abierta": "Veterinaria",
  "restaurante-metro": "Restaurante · Manuel Montt",
  "restaurante-oficinas": "Restaurante · oficinas",
  "restaurante-barato": "Almuerzos baratos",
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
}: EntradaChatProps) {
  const pregunta = aviso?.tipo === "pregunta";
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
        {pregunta ? "Tu respuesta" : "¿Qué negocio quieres abrir?"}
      </label>
      {aviso && !cargando ? (
        <div className={estilos.aviso} data-tipo={aviso.tipo} role="status">
          {aviso.citado ? <p className={estilos.avisoCitado}>«{aviso.citado}»</p> : null}
          <p className={estilos.avisoMensaje}>{aviso.mensaje}</p>
          {aviso.sugerencias.length > 0 ? (
            <div className={estilos.avisoSugerencias} role="group" aria-label="Respuestas rápidas">
              {aviso.sugerencias.map((sugerencia) => (
                <button key={sugerencia} type="button" className={estilos.ejemplo} onClick={() => onEnviar(sugerencia)}>
                  {sugerencia}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <textarea
        id="texto-negocio"
        className={estilos.textarea}
        value={texto}
        onChange={(evento) => onTextoChange(evento.target.value)}
        onKeyDown={alPresionarTecla}
        placeholder={
          pregunta
            ? "Ej.: una peluquería de barrio"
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
          ) : (
            "Analizar zonas"
          )}
        </button>
      </div>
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
