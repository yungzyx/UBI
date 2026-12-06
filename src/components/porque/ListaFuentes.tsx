import type { Fuente } from "@/lib/types";
import { formatearFecha, fuentesUnicas } from "./formato";
import estilos from "./PanelPorque.module.css";
import { Icono } from "@/components/ui/Icono";

export function LineaFuente({ fuente }: { fuente: Fuente }) {
  return (
    <span className={estilos.fuente}>
      <span className={estilos.fuenteNombre}>{fuente.nombre}</span>
      {fuente.detalle ? <span className={estilos.fuenteDetalle}> · {fuente.detalle}</span> : null}
      <span className={estilos.fuenteFecha}> · {formatearFecha(fuente.fecha)}</span>
      {fuente.url ? (
        <>
          {" · "}
          <a className={estilos.fuenteEnlace} href={fuente.url} target="_blank" rel="noopener noreferrer">
            Ver fuente <Icono nombre="afuera" />
          </a>
        </>
      ) : null}
    </span>
  );
}

export function ListaFuentes({ fuentes, titulo = "Fuentes" }: { fuentes: Fuente[]; titulo?: string }) {
  const unicas = fuentesUnicas(fuentes);
  if (unicas.length === 0) return null;
  return (
    <div className={estilos.listaFuentes}>
      <p className={estilos.listaFuentesTitulo}>{titulo}</p>
      <ol>
        {unicas.map((fuente, i) => (
          <li key={i}>
            <LineaFuente fuente={fuente} />
          </li>
        ))}
      </ol>
    </div>
  );
}
