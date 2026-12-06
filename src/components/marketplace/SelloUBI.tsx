import type { SelloUBI as Sello } from "@/lib/types";
import { formatoFecha } from "./formato";
import { etiquetaGiro } from "./giros";
import s from "./marketplace.module.css";
import { Icono } from "@/components/ui/Icono";

interface Props {
  sello: Sello;
  giro?: string;
}

export function SelloUBI({ sello, giro }: Props) {
  const permitido = giro ? sello.girosPermitidos.includes(giro) : null;
  const estado = permitido === false ? s.selloNo : permitido ? s.selloSi : s.selloNeutro;
  return (
    <section className={`${s.sello} ${estado}`} aria-label="Sello UBI">
      <header className={s.selloCabecera}>
        <span className={s.selloIcono} aria-hidden>
          <Icono nombre={permitido === false ? "prohibido" : "check"} />
        </span>
        <div>
          <p className={s.selloMarca}>Sello UBI</p>
          <p className={s.selloVeredicto}>
            {permitido === null
              ? `Zona PRC ${sello.zonaPRC}`
              : `${etiquetaGiro(giro!)}: ${permitido ? "uso permitido" : "uso no permitido"} en zona ${sello.zonaPRC}`}
          </p>
        </div>
      </header>
      <div className={s.selloCuerpo}>
        <p className={s.selloEtiqueta}>Giros permitidos en esta ubicación</p>
        {sello.girosPermitidos.length > 0 ? (
          <ul className={s.giros}>
            {sello.girosPermitidos.map((g) => (
              <li key={g} className={g === giro ? s.giroActual : undefined}>
                {etiquetaGiro(g)}
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.selloSinDatos}>Sin giros comerciales registrados para esta zona.</p>
        )}
        <p className={s.selloFuente}>
          Fuente: {sello.fuente.nombre}
          {sello.fuente.detalle ? ` · ${sello.fuente.detalle}` : ""} · {formatoFecha(sello.fuente.fecha)}
        </p>
        <p className={s.selloDom}>
          <strong>Confirmación final: DOM.</strong> {sello.advertencia} (Dirección de Obras Municipales).
        </p>
      </div>
    </section>
  );
}
