"use client";

import { motion } from "motion/react";
import type { Perfil } from "@/lib/types";
import { AVISO_SIN_IA, CATALOGO_FACTORES, FACTORES_BASE } from "@/lib/factores";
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

const NOTA_NORMATIVA =
  "La normativa no tiene peso: es un filtro. Si el Plan Regulador no permite tu giro, la zona se descarta.";

export function PerfilInterpretado({ perfil, cargando }: { perfil: Perfil | null; cargando?: boolean }) {
  if (!perfil) {
    return (
      <section className={estilos.perfil} aria-busy={cargando}>
        <h2 className={estilos.subtitulo}>Lo que entendimos</h2>
        {cargando ? (
          <div className={estilos.esqueleto} aria-label="Interpretando tu mensaje">
            <span />
            <span />
            <span />
            <span />
          </div>
        ) : (
          <p className={estilos.vacio}>
            Aquí verás tu negocio y cuánto pesa cada factor.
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
      <h2 className={estilos.giro} title={perfil.descripcionGiro}>
        <span className="solo-lectores">Lo que entendimos: </span>
        {perfil.descripcionGiro}
      </h2>
      <ul className={estilos.chips} aria-label="Datos del negocio">
        <li className={estilos.codigo} title="Fila de usos del Plan Regulador con que se revisa cada zona">
          {perfil.factores.giroNormativa
            ? `Plan Regulador: ${etiquetaGiro(perfil.factores.giroNormativa)}`
            : "Plan Regulador: sin uso equivalente → DOM"}
        </li>
        {perfil.publicoObjetivo.map((p) => (
          <li key={p} className={estilos.chip} title="Público objetivo">
            {etiquetaPublico(p)}
          </li>
        ))}
        {perfil.presupuestoArriendoMensualCLP !== undefined ? (
          <li className={estilos.chipCifra} title="Presupuesto de arriendo">
            {formatearCLP(perfil.presupuestoArriendoMensualCLP)}
            <small>/mes</small>
          </li>
        ) : null}
        {perfil.superficieMinM2 !== undefined ? (
          <li className={estilos.chipCifra} title="Superficie mínima">
            {formatearNumero(perfil.superficieMinM2)} m²
          </li>
        ) : null}
      </ul>

      <h3 className={estilos.subtitulo}>
        Lo que importa{" "}
        <span
          className={estilos.info}
          tabIndex={0}
          role="note"
          aria-label={NOTA_NORMATIVA}
          title={NOTA_NORMATIVA}
        >
          i
        </span>
      </h3>
      {origen === "generico" && <p className={estilos.aviso}>{AVISO_SIN_IA}: se usan los {FACTORES_BASE.length} factores básicos, todos con el mismo peso.</p>}
      <ul className={estilos.pesos}>
        {pesos.map((dimension) => (
          <li key={dimension}>
            <details className={estilos.factor}>
              <summary title={DESCRIPCION_DIMENSION[dimension]}>
                <span className={estilos.pesoEtiqueta}>{ETIQUETA_DIMENSION[dimension]}</span>
                <span className={estilos.pesoBarra}>
                  {/* Crece con un resorte cuando llega un perfil nuevo: muestra que el peso cambió. */}
                  <motion.span
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: perfil.pesos[dimension] / maximo }}
                    transition={{ type: "spring", bounce: 0, visualDuration: 0.5 }}
                  />
                </span>
                <strong>{formatearPorcentaje(perfil.pesos[dimension])}</strong>
              </summary>
              <div className={estilos.ficha}>
                <p className={estilos.pregunta}>{CATALOGO_FACTORES[dimension].pregunta}</p>
                <p>
                  <span className={estilos.rotulo}>Incluye:</span> {CATALOGO_FACTORES[dimension].incluye.join(", ")}
                </p>
                <p>
                  <span className={estilos.rotulo}>Le sirve a:</span> {CATALOGO_FACTORES[dimension].sirveA.join(", ")}
                </p>
              </div>
              {justificacion[dimension] ? (
                <p className={estilos.justificacion}>{justificacion[dimension]}</p>
              ) : null}
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
