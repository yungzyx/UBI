import type { Aviso } from "@/lib/types";
import s from "./marketplace.module.css";

/** Fuente de un aviso real: portal, fecha de extracción y enlace al aviso original. */
export function OrigenAviso({ aviso }: { aviso: Pick<Aviso, "origen"> }) {
  if (!aviso.origen) return null;
  const { portal, url, fecha } = aviso.origen;
  return (
    <p className={s.origen}>
      Aviso publicado en {portal} (extraído el {fecha}). Precio pedido, puede estar desactualizado.{" "}
      <a href={url} target="_blank" rel="noopener noreferrer">
        Ver aviso original ↗
      </a>
    </p>
  );
}
