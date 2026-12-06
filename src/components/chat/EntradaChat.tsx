"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { CASOS_DEMO_TEXTOS } from "@/lib/agentes/casos-demo";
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
}

export function EntradaChat({
  texto,
  onTextoChange,
  onEnviar,
  cargando,
  error,
  onReintentar,
  slotMicrofono,
}: EntradaChatProps) {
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
      <label htmlFor="texto-negocio" className={estilos.etiqueta}>
        Cuéntanos qué negocio quieres abrir
      </label>
      <textarea
        id="texto-negocio"
        className={estilos.textarea}
        value={texto}
        onChange={(evento) => onTextoChange(evento.target.value)}
        onKeyDown={alPresionarTecla}
        placeholder="Ej.: Quiero abrir un local para familias jóvenes, con un arriendo de hasta 1,5 millones y al menos 50 m²."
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
        <p className={estilos.estado} role="status">
          Revisando el Plan Regulador y cruzando los factores que importan para tu negocio…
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
