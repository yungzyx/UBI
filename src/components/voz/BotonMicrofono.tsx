"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DURACION_MAX_GRABACION_S,
  MENSAJES_ERROR_VOZ,
  TIMEOUT_STT_MS,
  elegirMimeGrabacion,
  esCodigoErrorVoz,
  extensionPara,
  validarAudio,
  type RespuestaErrorVoz,
  type RespuestaVoz,
} from "@/lib/voz";
import estilos from "./BotonMicrofono.module.css";

type Estado = "listo" | "pidiendo_permiso" | "grabando" | "transcribiendo" | "no_disponible";

interface Aviso {
  tipo: "error" | "info";
  texto: string;
}

export interface BotonMicrofonoProps {
  onTranscripcion: (texto: string) => void;
  deshabilitado?: boolean;
  duracionMaxSeg?: number;
}

const DURACION_AVISO_MS = 6_000;

function mensajeErrorMicrofono(error: unknown): string {
  const nombre = error instanceof DOMException ? error.name : "";
  if (nombre === "NotAllowedError" || nombre === "SecurityError") {
    return "Sin permiso para usar el micrófono. Actívalo en el navegador o escribe tu objetivo.";
  }
  if (nombre === "NotFoundError" || nombre === "OverconstrainedError") {
    return "No encontramos un micrófono. Escribe tu objetivo en el chat.";
  }
  return "No pudimos abrir el micrófono. Escribe tu objetivo en el chat.";
}

function formatearSegundos(segundos: number): string {
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
}

function IconoMicrofono({ tachado }: { tachado?: boolean }) {
  return (
    <svg className={estilos.icono} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
      {tachado ? <path d="M4 4l16 16" /> : null}
    </svg>
  );
}

export function BotonMicrofono({
  onTranscripcion,
  deshabilitado = false,
  duracionMaxSeg = DURACION_MAX_GRABACION_S,
}: BotonMicrofonoProps) {
  const [estado, setEstado] = useState<Estado>("listo");
  const [motivoNoDisponible, setMotivoNoDisponible] = useState("");
  const [segundos, setSegundos] = useState(0);
  const [aviso, setAviso] = useState<Aviso | null>(null);

  const grabadora = useRef<MediaRecorder | null>(null);
  const flujo = useRef<MediaStream | null>(null);
  const trozos = useRef<Blob[]>([]);
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);
  const temporizadorAviso = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peticion = useRef<AbortController | null>(null);
  const montado = useRef(true);
  const onTranscripcionRef = useRef(onTranscripcion);
  onTranscripcionRef.current = onTranscripcion;

  const mostrarAviso = useCallback((nuevo: Aviso | null) => {
    if (temporizadorAviso.current) clearTimeout(temporizadorAviso.current);
    setAviso(nuevo);
    if (nuevo) temporizadorAviso.current = setTimeout(() => setAviso(null), DURACION_AVISO_MS);
  }, []);

  const liberarMicrofono = useCallback(() => {
    if (reloj.current) clearInterval(reloj.current);
    reloj.current = null;
    flujo.current?.getTracks().forEach((pista) => pista.stop());
    flujo.current = null;
  }, []);

  useEffect(() => {
    montado.current = true;
    const navegadorPuede =
      typeof window !== "undefined" &&
      typeof window.MediaRecorder !== "undefined" &&
      !!navigator.mediaDevices?.getUserMedia;
    if (!navegadorPuede) {
      setEstado("no_disponible");
      setMotivoNoDisponible("Tu navegador no permite grabar audio aquí. Escribe tu objetivo en el chat.");
    } else {
      fetch("/api/voz", { signal: AbortSignal.timeout(5_000) })
        .then((r) => (r.ok ? r.json() : null))
        .then((datos: { disponible?: boolean } | null) => {
          if (montado.current && datos && datos.disponible === false) {
            setMotivoNoDisponible(MENSAJES_ERROR_VOZ.sin_clave);
            setEstado((actual) => (actual === "listo" ? "no_disponible" : actual));
          }
        })
        .catch(() => undefined);
    }
    return () => {
      montado.current = false;
      peticion.current?.abort();
      if (grabadora.current && grabadora.current.state !== "inactive") {
        grabadora.current.onstop = null;
        grabadora.current.stop();
      }
      liberarMicrofono();
      if (temporizadorAviso.current) clearTimeout(temporizadorAviso.current);
    };
  }, [liberarMicrofono]);

  const transcribir = useCallback(
    async (audio: Blob) => {
      const validacion = validarAudio(audio);
      if (!validacion.ok) {
        setEstado("listo");
        mostrarAviso({ tipo: "error", texto: MENSAJES_ERROR_VOZ[validacion.codigo] });
        return;
      }
      setEstado("transcribiendo");
      const controlador = new AbortController();
      peticion.current = controlador;
      const formulario = new FormData();
      formulario.append("audio", audio, `grabacion.${extensionPara(audio.type) ?? "webm"}`);
      try {
        const respuesta = await fetch("/api/voz", {
          method: "POST",
          body: formulario,
          signal: AbortSignal.any([controlador.signal, AbortSignal.timeout(TIMEOUT_STT_MS + 3_000)]),
        });
        const datos = (await respuesta.json().catch(() => null)) as RespuestaVoz | RespuestaErrorVoz | null;
        if (!montado.current) return;
        if (respuesta.ok && datos && "texto" in datos) {
          onTranscripcionRef.current(datos.texto);
          setEstado("listo");
          mostrarAviso(
            datos.mock
              ? { tipo: "info", texto: "Transcripción de prueba (modo mock): revisa el texto antes de enviar." }
              : { tipo: "info", texto: "Listo: revisa el texto y presiona «Analizar zonas»." },
          );
          return;
        }
        const codigo = datos && "codigo" in datos && esCodigoErrorVoz(datos.codigo) ? datos.codigo : "error_proveedor";
        if (codigo === "sin_clave") {
          setEstado("no_disponible");
          setMotivoNoDisponible(MENSAJES_ERROR_VOZ.sin_clave);
        } else {
          setEstado("listo");
        }
        mostrarAviso({ tipo: "error", texto: MENSAJES_ERROR_VOZ[codigo] });
      } catch {
        if (!montado.current || controlador.signal.aborted) return;
        setEstado("listo");
        mostrarAviso({ tipo: "error", texto: MENSAJES_ERROR_VOZ.timeout });
      } finally {
        if (peticion.current === controlador) peticion.current = null;
      }
    },
    [mostrarAviso],
  );

  const detener = useCallback(() => {
    if (grabadora.current && grabadora.current.state !== "inactive") grabadora.current.stop();
  }, []);

  const empezar = useCallback(async () => {
    mostrarAviso(null);
    setEstado("pidiendo_permiso");
    let nuevoFlujo: MediaStream;
    try {
      nuevoFlujo = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      if (!montado.current) return;
      setEstado("listo");
      mostrarAviso({ tipo: "error", texto: mensajeErrorMicrofono(error) });
      return;
    }
    if (!montado.current) {
      nuevoFlujo.getTracks().forEach((pista) => pista.stop());
      return;
    }
    flujo.current = nuevoFlujo;

    let nuevaGrabadora: MediaRecorder;
    try {
      const mimeType = elegirMimeGrabacion((mime) => MediaRecorder.isTypeSupported(mime));
      nuevaGrabadora = new MediaRecorder(nuevoFlujo, mimeType ? { mimeType } : undefined);
    } catch {
      liberarMicrofono();
      setEstado("listo");
      mostrarAviso({ tipo: "error", texto: MENSAJES_ERROR_VOZ.formato_no_soportado });
      return;
    }

    trozos.current = [];
    nuevaGrabadora.ondataavailable = (evento) => {
      if (evento.data.size > 0) trozos.current.push(evento.data);
    };
    nuevaGrabadora.onstop = () => {
      liberarMicrofono();
      grabadora.current = null;
      const tipo = nuevaGrabadora.mimeType || trozos.current[0]?.type || "audio/webm";
      void transcribir(new Blob(trozos.current, { type: tipo }));
    };
    grabadora.current = nuevaGrabadora;
    nuevaGrabadora.start(250);
    setSegundos(0);
    setEstado("grabando");
    const inicio = Date.now();
    reloj.current = setInterval(() => {
      const transcurridos = Math.floor((Date.now() - inicio) / 1000);
      setSegundos(transcurridos);
      if (transcurridos >= duracionMaxSeg) detener();
    }, 250);
  }, [detener, duracionMaxSeg, liberarMicrofono, mostrarAviso, transcribir]);

  const alPresionar = () => {
    if (estado === "grabando") return detener();
    if (estado === "no_disponible") return mostrarAviso({ tipo: "error", texto: motivoNoDisponible });
    if (estado === "listo" && !deshabilitado) void empezar();
  };

  const ocupado = estado === "pidiendo_permiso" || estado === "transcribiendo";
  const bloqueado = ocupado || (deshabilitado && estado !== "grabando");

  let etiqueta = "Hablar";
  let titulo = "Dicta tu objetivo por voz";
  if (estado === "pidiendo_permiso") etiqueta = "Permiso…";
  if (estado === "grabando") {
    etiqueta = `Detener · ${formatearSegundos(segundos)}`;
    titulo = "Detener la grabación y transcribir";
  }
  if (estado === "transcribiendo") etiqueta = "Transcribiendo…";
  if (estado === "no_disponible") titulo = motivoNoDisponible;

  return (
    <div className={estilos.contenedor}>
      <button
        type="button"
        className={estilos.boton}
        data-estado={estado}
        onClick={alPresionar}
        disabled={bloqueado}
        aria-pressed={estado === "grabando"}
        aria-label={estado === "no_disponible" ? `Voz no disponible. ${motivoNoDisponible}` : etiqueta}
        title={titulo}
      >
        {estado === "grabando" ? <span className={estilos.punto} aria-hidden="true" /> : null}
        {estado === "transcribiendo" || estado === "pidiendo_permiso" ? (
          <span className={estilos.spinner} aria-hidden="true" />
        ) : null}
        {estado === "listo" || estado === "no_disponible" ? <IconoMicrofono tachado={estado === "no_disponible"} /> : null}
        <span className={estilos.etiqueta}>{etiqueta}</span>
      </button>
      {aviso ? (
        <p className={estilos.aviso} data-tipo={aviso.tipo} role={aviso.tipo === "error" ? "alert" : "status"}>
          {aviso.texto}
        </p>
      ) : null}
    </div>
  );
}
