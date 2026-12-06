"use client";

import { useEffect, useRef, useState } from "react";
import type { EstadoCondicion, PasoTramite, Perfil, PlanTramites as DatosPlan } from "@/lib/types";
import { ListaFuentes, LineaFuente } from "./ListaFuentes";
import estilos from "./PlanTramites.module.css";
import { Icono } from "@/components/ui/Icono";

const ETIQUETA_CONDICION: Record<string, string> = {
  vende_alcohol: "Vende alcohol",
  elabora_alimentos: "Elabora alimentos",
  vende_alimentos_envasados: "Vende alimentos envasados",
  atiende_publico: "Atiende público",
  obras_o_cambio_destino: "Obras o cambio de destino",
  publicidad_exterior: "Publicidad exterior",
};

const ESTADO: Record<EstadoCondicion, string> = { si: "Sí", no: "No", a_confirmar: "A confirmar" };

export interface PlanTramitesProps {
  perfil: Perfil;
  zona: string;
  alternativas: { id: string; nombre?: string }[];
  /** Si viene de un aviso del marketplace: el plan considera su uso actual (cambio de destino). */
  avisoId?: string;
}

type Estado =
  | { tipo: "cerrado" }
  | { tipo: "cargando" }
  | { tipo: "listo"; plan: DatosPlan }
  | { tipo: "error"; mensaje: string };

async function pedirPlan(props: PlanTramitesProps, senal: AbortSignal): Promise<DatosPlan> {
  const res = await fetch("/api/tramites", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      perfil: props.perfil,
      zona: props.zona,
      alternativas: props.alternativas,
      ...(props.avisoId ? { avisoId: props.avisoId } : {}),
    }),
    signal: senal,
  });
  const cuerpo = await res.json().catch(() => null);
  if (!res.ok) throw new Error(cuerpo?.error ?? `No se pudo armar el plan (${res.status}).`);
  return cuerpo as DatosPlan;
}

const CANAL: Record<PasoTramite["dondeSeHace"]["canal"], string> = {
  en_linea: "En línea",
  presencial: "Presencial",
  consultar: "Consulta dónde se pide",
};

function Paso({ paso, n }: { paso: PasoTramite; n: number }) {
  const puede = paso.aplica === "puede_aplicar";
  return (
    <li className={puede ? estilos.pasoPuede : estilos.paso} style={{ animationDelay: `${Math.min(n, 8) * 50}ms` }}>
      <span className={estilos.numero} aria-hidden>
        {n}
      </span>
      <div className={estilos.pasoCuerpo}>
        <p className={estilos.pasoTitulo}>
          <strong>{paso.nombre}</strong>
          {puede ? <span className={estilos.chipPuede}>Puede aplicar</span> : null}
        </p>
        <p className={estilos.institucion}>{paso.institucion}</p>
        <p className={estilos.canal}>
          <span className={estilos.canalChip}>{CANAL[paso.dondeSeHace.canal] ?? CANAL.consultar}</span>
          {paso.dondeSeHace.url ? (
            <a className={estilos.enlace} href={paso.dondeSeHace.url} target="_blank" rel="noopener noreferrer">
              Ir al trámite <Icono nombre="afuera" />
            </a>
          ) : null}
        </p>
        <p className={estilos.texto}>{paso.explicacion ?? paso.paraQue}</p>
        <details className={estilos.detalles}>
          <summary>Requisitos y fuente</summary>
          <div className={estilos.detallesCuerpo}>
            <p className={estilos.porque}>{paso.porque}</p>
            {paso.referencia ? (
              <p className={estilos.referencia}>
                Requisitos de referencia según la guía de {paso.referencia}. Esta municipalidad puede pedir otros y fija
                sus propios plazos y costos.
              </p>
            ) : null}
            {paso.requisitos.length > 0 ? (
              <ul className={estilos.requisitos}>
                {paso.requisitos.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            ) : null}
            {paso.plazo ? (
              <div className={estilos.dato}>
                <p>
                  <strong>Plazo:</strong> {paso.plazo.texto}
                </p>
                <p className={estilos.fuenteChica}>
                  <LineaFuente fuente={paso.plazo.fuente} />
                </p>
              </div>
            ) : null}
            {paso.costo ? (
              <div className={estilos.dato}>
                <p>
                  <strong>Costo:</strong> {paso.costo.texto}
                </p>
                <p className={estilos.fuenteChica}>
                  <LineaFuente fuente={paso.costo.fuente} />
                </p>
              </div>
            ) : null}
            <div className={estilos.dato}>
              <p>
                <strong>Fuente</strong>
              </p>
              <p className={estilos.fuenteChica}>
                <LineaFuente fuente={paso.fuente} />
              </p>
            </div>
          </div>
        </details>
      </div>
    </li>
  );
}

function CopiarConsulta({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      className={estilos.botonGota}
      onClick={() => {
        navigator.clipboard?.writeText(texto).then(
          () => setCopiado(true),
          () => setCopiado(false),
        );
      }}
    >
      {copiado ? (
        <>
          Copiado <Icono nombre="check" />
        </>
      ) : (
        "Copiar consulta"
      )}
    </button>
  );
}

function VistaPlan({ plan }: { plan: DatosPlan }) {
  const activas = plan.condiciones.filter((c) => c.estado !== "no");
  const noAplican = plan.condiciones.filter((c) => c.estado === "no");
  return (
    <div className={estilos.plan}>
      <p className={estilos.advertencia} role="note">
        <Icono nombre="info" className={estilos.advertenciaIcono} />
        <span>{plan.advertencia}</span>
      </p>

      {plan.soluciones.length > 0 ? (
        <section aria-label="Qué hacer primero" className={estilos.seccion}>
          <h4 className={estilos.subtitulo}>Qué hacer primero</h4>
          <ul className={estilos.soluciones}>
            {plan.soluciones.map((s, i) => (
              <li key={i} className={estilos.solucion} style={{ animationDelay: `${i * 60}ms` }}>
                <span className={estilos.solucionIcono} aria-hidden>
                  <Icono nombre="alerta" />
                </span>
                <div className={estilos.solucionCuerpo}>
                  <strong>{s.problema}</strong>
                  <span>{s.propuesta}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {activas.length > 0 || noAplican.length > 0 ? (
        <section aria-label="Lo que activa trámites en tu negocio" className={estilos.seccion}>
          <h4 className={estilos.subtitulo}>Tu negocio</h4>
          {activas.length > 0 ? (
            <ul className={estilos.condiciones}>
              {activas.map((c) => (
                <li key={c.id} className={estilos[`cond_${c.estado}`]} title={c.justificacion}>
                  <Icono nombre={c.estado === "si" ? "check" : "alerta"} />
                  {ETIQUETA_CONDICION[c.id] ?? c.id}
                  {c.estado === "a_confirmar" ? <span className={estilos.condEstado}>· {ESTADO[c.estado]}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {noAplican.length > 0 ? (
            <p className={estilos.noAplican}>
              No aplica: {noAplican.map((c) => ETIQUETA_CONDICION[c.id] ?? c.id).join(", ")}.
            </p>
          ) : null}
        </section>
      ) : null}

      <section aria-label="Pasos en orden" className={estilos.seccion}>
        <h4 className={estilos.subtitulo}>
          Pasos en orden <span className={estilos.cuenta}>{plan.pasos.length}</span>
        </h4>
        <ol className={estilos.pasos}>
          {plan.pasos.map((p, i) => (
            <Paso key={p.id} paso={p} n={i + 1} />
          ))}
        </ol>
      </section>

      {plan.consultaDOM ? (
        <section aria-label="Consulta a la DOM" className={estilos.consulta}>
          <div className={estilos.consultaCabecera}>
            <h4 className={estilos.subtitulo}>Consulta a la DOM</h4>
            <CopiarConsulta texto={plan.consultaDOM.texto} />
          </div>
          <p className={estilos.consultaTexto}>{plan.consultaDOM.texto}</p>
          <ListaFuentes fuentes={plan.consultaDOM.citas} titulo="Citas" />
        </section>
      ) : null}

      {plan.origen === "plantilla" ? (
        <p className={estilos.nota}>Explicaciones de plantilla: el asistente de IA no respondió a tiempo. Los pasos son los mismos.</p>
      ) : null}
    </div>
  );
}

/** «Qué necesito para abrir aquí»: pide el plan a /api/tramites al abrirse y lo muestra en orden. */
export function PlanTramites(props: PlanTramitesProps) {
  const [estado, setEstado] = useState<Estado>({ tipo: "cerrado" });
  const control = useRef<AbortController | null>(null);
  const clave = `${props.zona}|${props.avisoId ?? ""}|${props.perfil.textoOriginal}`;

  // Al cambiar de zona o de análisis, el plan anterior ya no vale.
  useEffect(() => {
    control.current?.abort();
    setEstado({ tipo: "cerrado" });
  }, [clave]);

  useEffect(() => () => control.current?.abort(), []);

  const abrir = () => {
    control.current?.abort();
    const c = new AbortController();
    control.current = c;
    setEstado({ tipo: "cargando" });
    pedirPlan(props, c.signal).then(
      (plan) => setEstado({ tipo: "listo", plan }),
      (e: Error) => {
        if (e.name !== "AbortError") setEstado({ tipo: "error", mensaje: e.message });
      },
    );
  };

  return (
    <section className={estilos.contenedor} aria-live="polite">
      {estado.tipo === "cerrado" || estado.tipo === "error" ? (
        <button type="button" className={estilos.botonPrincipal} onClick={abrir}>
          <span>Qué necesito para abrir aquí</span>
          <span className={estilos.botonFlecha} aria-hidden>
            <Icono nombre="flecha" />
          </span>
        </button>
      ) : null}
      {estado.tipo === "cargando" ? (
        <p className={estilos.cargando}>
          <span className={estilos.cargandoPunto} aria-hidden />
          Armando tu plan de trámites…
        </p>
      ) : null}
      {estado.tipo === "error" ? <p className={estilos.error}>{estado.mensaje}</p> : null}
      {estado.tipo === "listo" ? (
        <>
          <div className={estilos.cabecera}>
            <h3 className={estilos.titulo}>Qué necesitas para abrir aquí</h3>
            <button
              type="button"
              className={estilos.botonCerrar}
              aria-label="Cerrar el plan de trámites"
              onClick={() => setEstado({ tipo: "cerrado" })}
            >
              <Icono nombre="cerrar" />
            </button>
          </div>
          <VistaPlan plan={estado.plan} />
        </>
      ) : null}
    </section>
  );
}

export { VistaPlan };
