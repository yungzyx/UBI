"use client";

import { useState } from "react";
import s from "./marketplace.module.css";

export function FotoAviso({ src, alt }: { src?: string; alt: string }) {
  const [fallo, setFallo] = useState(false);
  return (
    <div className={s.foto}>
      {src && !fallo ? (
        <img src={src} alt={alt} loading="lazy" onError={() => setFallo(true)} />
      ) : (
        <div className={s.fotoVacia} aria-hidden>
          ▦
        </div>
      )}
      <span className={s.fotoMarca}>Foto · dato de ejemplo</span>
    </div>
  );
}
