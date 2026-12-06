import type { Explicacion, ZonaDescartada } from "@/lib/types";
import { EvidenciaEvaluador } from "./EvidenciaEvaluador";
import { ListaFuentes } from "./ListaFuentes";
import { estadoNormativa, formatearNumero } from "./formato";
import estilos from "./PanelPorque.module.css";
import { Icono } from "@/components/ui/Icono";

interface Props {
  descartada: ZonaDescartada;
  nombre: string;
  zonaPRC?: string;
  explicacion?: Explicacion["descartadaDestacada"];
  puestoSinFiltro: number;
}

export function TarjetaDescartada({ descartada, nombre, zonaPRC, explicacion, puestoSinFiltro }: Props) {
  const { normativa } = descartada;
  const ambigua = normativa.permitido === "ambiguo";
  const textoExplicacion = explicacion && explicacion.zona === descartada.zona ? explicacion : null;
  return (
    <section className={ambigua ? estilos.descartadaAmbigua : estilos.descartada} aria-labelledby="titulo-descartada">
      <p className={estilos.descartadaSello}>
        <Icono nombre={ambigua ? "alerta" : "prohibido"} />{" "}
        {ambigua ? "Consultar con la DOM" : "Descartada por el Plan Regulador"}
      </p>
      <h2 id="titulo-descartada" className={estilos.descartadaNombre}>
        {nombre}
        {zonaPRC ? <span className={estilos.chipPRC}>Zona PRC {zonaPRC}</span> : null}
      </h2>
      <div className={estilos.descartadaPuntaje}>
        <span className={estilos.descartadaHabria}>Habría sacado</span>
        <span className={estilos.descartadaCifra}>
          <span className={estilos.tachado}>{formatearNumero(descartada.puntajeSinFiltro)}</span>
          <small>/100</small>
        </span>
        {puestoSinFiltro === 1 ? (
          <span className={estilos.descartadaPuesto}>y habría sido tu recomendación n.º 1</span>
        ) : (
          <span className={estilos.descartadaPuesto}>y habría quedado en el puesto {puestoSinFiltro}</span>
        )}
      </div>
      <dl className={estilos.descartadaNorma}>
        {normativa.articulo ? (
          <>
            <dt>Artículo</dt>
            <dd>{normativa.articulo}</dd>
          </>
        ) : null}
        <dt>Razón</dt>
        <dd>{normativa.razon}</dd>
        <dt>Estado</dt>
        <dd>{estadoNormativa(normativa).titulo}</dd>
      </dl>
      {textoExplicacion ? (
        <div className={estilos.descartadaExplicacion}>
          <p>{textoExplicacion.texto}</p>
          <ListaFuentes fuentes={textoExplicacion.citas} titulo="Citas" />
        </div>
      ) : null}
      <p className={estilos.descartadaMoraleja}>
        Sin el filtro normativo, esta zona parecía {puestoSinFiltro === 1 ? "la mejor" : "una buena opción"}. Por eso
        UBI revisa el Plan Regulador antes de recomendar. La confirmación final corresponde a la DOM.
      </p>
      <EvidenciaEvaluador resultado={normativa} />
    </section>
  );
}
