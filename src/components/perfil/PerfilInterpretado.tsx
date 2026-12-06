import type { Perfil } from "@/lib/types";
import { AVISO_SIN_IA } from "@/lib/factores";
import { etiquetaGiro } from "@/components/marketplace/giros";
import {
  DESCRIPCION_DIMENSION,
  ETIQUETA_DIMENSION,
  factoresElegidos,
  etiquetaPublico,
  formatearCLP,
  formatearNumero,
  formatearPorcentaje,
} from "@/components/porque/formato";
import estilos from "./PerfilInterpretado.module.css";

export function PerfilInterpretado({ perfil, cargando }: { perfil: Perfil | null; cargando?: boolean }) {
  if (!perfil) {
    return (
      <section className={estilos.perfil} aria-busy={cargando}>
        <h2 className={estilos.titulo}>Lo que entendimos</h2>
        {cargando ? (
          <div className={estilos.esqueleto} aria-label="Interpretando tu mensaje">
            <span />
            <span />
            <span />
            <span />
          </div>
        ) : (
          <p className={estilos.vacio}>
            Aquí verás tu negocio interpretado: giro, público, presupuesto, superficie y cuánto pesa cada criterio.
          </p>
        )}
      </section>
    );
  }

  const pesos = factoresElegidos(perfil.pesos);
  const { justificacion, origen } = perfil.factores;
  const maximo = Math.max(...pesos.map((d) => perfil.pesos[d]), 0.0001);

  return (
    <section className={`${estilos.perfil} ${cargando ? estilos.atenuado : ""}`} aria-busy={cargando}>
      <h2 className={estilos.titulo}>Lo que entendimos</h2>
      <dl className={estilos.datos}>
        <div className={estilos.giro}>
          <dt>Giro</dt>
          <dd>
            {perfil.descripcionGiro}
            <span
              className={estilos.codigo}
              title="Fila de usos del Plan Regulador con que se revisa cada zona"
            >
              {perfil.factores.giroNormativa
                ? `Plan Regulador: ${etiquetaGiro(perfil.factores.giroNormativa)}`
                : "Plan Regulador: sin uso equivalente → DOM"}
            </span>
          </dd>
        </div>
        <div className={estilos.ancho}>
          <dt>Público objetivo</dt>
          <dd className={estilos.chips}>
            {perfil.publicoObjetivo.length === 0 ? (
              <span className={estilos.noIndicado}>No indicado</span>
            ) : (
              perfil.publicoObjetivo.map((p) => (
                <span key={p} className={estilos.chip}>
                  {etiquetaPublico(p)}
                </span>
              ))
            )}
          </dd>
        </div>
        <div>
          <dt>Presupuesto de arriendo</dt>
          <dd className={estilos.cifra}>
            {perfil.presupuestoArriendoMensualCLP !== undefined ? (
              <>
                {formatearCLP(perfil.presupuestoArriendoMensualCLP)}
                <small> /mes</small>
              </>
            ) : (
              <span className={estilos.noIndicado}>No indicado</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Superficie mínima</dt>
          <dd className={estilos.cifra}>
            {perfil.superficieMinM2 !== undefined ? (
              <>{formatearNumero(perfil.superficieMinM2)} m²</>
            ) : (
              <span className={estilos.noIndicado}>No indicada</span>
            )}
          </dd>
        </div>
      </dl>

      <h3 className={estilos.subtitulo}>Lo que importa para tu negocio</h3>
      {origen === "generico" && <p className={estilos.aviso}>{AVISO_SIN_IA}: todos los factores pesan lo mismo.</p>}
      <ul className={estilos.pesos}>
        {pesos.map((dimension) => (
          <li key={dimension} title={DESCRIPCION_DIMENSION[dimension]}>
            <span className={estilos.pesoEtiqueta}>{ETIQUETA_DIMENSION[dimension]}</span>
            <span className={estilos.pesoBarra}>
              <span style={{ width: `${(perfil.pesos[dimension] / maximo) * 100}%` }} />
            </span>
            <strong>{formatearPorcentaje(perfil.pesos[dimension])}</strong>
            {justificacion[dimension] && <small className={estilos.justificacion}>{justificacion[dimension]}</small>}
          </li>
        ))}
      </ul>
      <p className={estilos.nota}>
        La normativa no tiene peso: es un filtro. Si el Plan Regulador no permite tu giro, la zona se descarta.
      </p>

      <blockquote className={estilos.cita}>
        «{perfil.textoOriginal}»<footer>Fuente: tu mensaje, interpretado por el agente Intérprete de UBI.</footer>
      </blockquote>
    </section>
  );
}
