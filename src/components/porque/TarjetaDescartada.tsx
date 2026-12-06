import type { Explicacion, ZonaDescartada } from "@/lib/types";
import { EvidenciaEvaluador } from "./EvidenciaEvaluador";
import { ListaFuentes } from "./ListaFuentes";
import { citaNormativa, formatearNumero } from "./formato";
import estilos from "./PanelPorque.module.css";
import { Icono } from "@/components/ui/Icono";

interface Props {
  descartada: ZonaDescartada;
  nombre: string;
  zonaPRC?: string;
  explicacion?: Explicacion["descartadaDestacada"];
  puestoSinFiltro: number;
}

/**
 * Zona vetada, sin repetir: dictamen y artículo en una línea, el puntaje que habría sacado tachado,
 * la cita textual de la ordenanza y, al desplegar, la explicación y la evidencia con sus fuentes.
 */
export function TarjetaDescartada({ descartada, nombre, zonaPRC, explicacion, puestoSinFiltro }: Props) {
  const { normativa } = descartada;
  const ambigua = normativa.permitido === "ambiguo";
  const textoExplicacion = explicacion && explicacion.zona === descartada.zona ? explicacion : null;
  return (
    <section className={estilos.descartada} data-tono={ambigua ? "ambiguo" : "prohibido"} aria-labelledby="titulo-descartada">
      <p className={estilos.descartadaSello}>
        <Icono nombre={ambigua ? "alerta" : "prohibido"} />
        <strong>{ambigua ? "Consultar con la DOM" : "Prohibido por el Plan Regulador"}</strong>
        {normativa.articulo ? <span className={estilos.normaArticulo}>{normativa.articulo}</span> : null}
      </p>
      <div>
        <h2 id="titulo-descartada" className={estilos.detalleNombre}>
          {nombre}
        </h2>
        {zonaPRC ? <p className={estilos.detalleZonaPRC}>Zona PRC {zonaPRC}</p> : null}
      </div>
      <p className={estilos.descartadaPuntaje}>
        <span className={estilos.descartadaCifra}>
          <span className={estilos.tachado}>{formatearNumero(descartada.puntajeSinFiltro)}</span>
          <small>/100</small>
        </span>
        <span className={estilos.descartadaPuesto}>
          {puestoSinFiltro === 1 ? "habría sido tu #1" : `habría quedado #${puestoSinFiltro}`}
        </span>
      </p>
      <blockquote className={estilos.descartadaCita}>{citaNormativa(normativa.razon)}</blockquote>
      <p className={estilos.textoTenue}>La confirmación final corresponde a la DOM.</p>
      <details className={estilos.plegable}>
        <summary>Ver explicación y evidencia</summary>
        <div className={estilos.descartadaMas}>
          <p>{normativa.razon}</p>
          {textoExplicacion ? (
            <>
              <p>{textoExplicacion.texto}</p>
              <ListaFuentes fuentes={textoExplicacion.citas} titulo="Citas" />
            </>
          ) : null}
          <EvidenciaEvaluador resultado={normativa} />
        </div>
      </details>
    </section>
  );
}
