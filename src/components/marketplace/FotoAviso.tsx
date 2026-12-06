"use client";

import { useState } from "react";
import s from "./marketplace.module.css";

export function FotoAviso({ src, alt, marca = "Foto · dato de ejemplo" }: { src?: string; alt: string; marca?: string }) {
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
      <span className={s.fotoMarca}>{marca}</span>
    </div>
  );
}
