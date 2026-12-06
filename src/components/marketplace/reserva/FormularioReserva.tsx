"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { Reserva } from "@/lib/pagos";
import { formatoCLP } from "../formato";
import s from "./reserva.module.css";

interface Props {
  avisoId: string;
  giro: string;
  montoCLP: number;
}

export function FormularioReserva({ avisoId, giro, montoCLP }: Props) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setEnviando(true);
    setError(null);
    try {
      const r = await fetch("/api/reserva", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          avisoId,
          giro,
          nombre: datos.get("nombre"),
          email: datos.get("email"),
          telefono: datos.get("telefono"),
          mensaje: datos.get("mensaje") || undefined,
        }),
      });
      if (!r.ok) {
        const mensajes: Record<number, string> = {
          400: "Revisa tus datos de contacto.",
          409: "El Sello UBI de este local no permite tu giro.",
        };
        throw new Error(mensajes[r.status] ?? `Error ${r.status}`);
      }
      const reserva = (await r.json()) as Reserva;
      const qs = new URLSearchParams({ codigo: reserva.codigo, giro });
      router.push(`/reserva/${encodeURIComponent(avisoId)}/confirmada?${qs}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos registrar la reserva.");
      setEnviando(false);
    }
  }

  return (
    <form className={s.formulario} onSubmit={enviar}>
      <label className={s.campo}>
        <span>Nombre</span>
        <input name="nombre" required minLength={2} autoComplete="name" placeholder="María González" />
      </label>
      <label className={s.campo}>
        <span>Correo</span>
        <input name="email" type="email" required autoComplete="email" placeholder="maria@minegocio.cl" />
      </label>
      <label className={s.campo}>
        <span>Teléfono</span>
        <input name="telefono" type="tel" required minLength={8} autoComplete="tel" placeholder="+56 9 1234 5678" />
      </label>
      <label className={s.campo}>
        <span>Mensaje al propietario (opcional)</span>
        <textarea name="mensaje" rows={3} maxLength={500} placeholder="¿Qué días puedes mostrar el local?" />
      </label>
      <label className={s.consentimiento}>
        <input type="checkbox" name="consentimiento" required />
        <span>Acepto que UBI comparta mis datos de contacto y el informe del local con el propietario o corredor.</span>
      </label>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <button className={s.pagar} type="submit" disabled={enviando}>
        {enviando ? "Procesando…" : `Pagar reserva · ${formatoCLP(montoCLP)}`}
      </button>
      <p className={s.modoNota}>Modo demostración: no se realiza ningún cobro.</p>
    </form>
  );
}
