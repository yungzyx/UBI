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

function Paso({ paso, n }: { paso: PasoTramite; n: number }) {
  return (
    <li className={paso.aplica === "si" ? estilos.paso : estilos.pasoPuede}>
      <span className={estilos.numero} aria-hidden>
        {n}
      </span>
      <div className={estilos.pasoCuerpo}>
        <p className={estilos.pasoTitulo}>
          <strong>{paso.nombre}</strong>
          {paso.aplica === "puede_aplicar" ? <span className={estilos.chipPuede}>Puede aplicar</span> : null}
        </p>
        <p className={estilos.institucion}>
          {paso.institucion} ·{" "}
          {paso.dondeSeHace.canal === "en_linea"
            ? "en línea"
            : paso.dondeSeHace.canal === "presencial"
              ? "presencial"
              : "consulta dónde y cómo se pide"}
          {paso.dondeSeHace.url ? (
            <>
              {" · "}
              <a href={paso.dondeSeHace.url} target="_blank" rel="noopener noreferrer">
                Dónde se hace <Icono nombre="afuera" />
              </a>
            </>
          ) : null}
        </p>
        <p className={estilos.texto}>{paso.explicacion ?? paso.paraQue}</p>
        <p className={estilos.porque}>{paso.porque}</p>
        {paso.referencia ? (
          <p className={estilos.referencia}>
            Trámite municipal: requisitos de referencia según la guía de {paso.referencia}. Esta municipalidad puede
            pedir otros y fija sus propios plazos y costos.
          </p>
        ) : null}
        <details className={estilos.detalles}>
          <summary>Requisitos y fuente</summary>
          {paso.requisitos.length > 0 ? (
            <ul>
              {paso.requisitos.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
          {paso.plazo ? (
            <p>
              <strong>Plazo:</strong> {paso.plazo.texto} <span className={estilos.fuenteChica}>(<LineaFuente fuente={paso.plazo.fuente} />)</span>
            </p>
          ) : null}
          {paso.costo ? (
            <p>
              <strong>Costo:</strong> {paso.costo.texto} <span className={estilos.fuenteChica}>(<LineaFuente fuente={paso.costo.fuente} />)</span>
            </p>
          ) : null}
          <p className={estilos.fuenteChica}>
            Fuente: <LineaFuente fuente={paso.fuente} />
          </p>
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
      className={estilos.botonSecundario}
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
  const noAplican = plan.condiciones.filter((c) => c.estado === "no");
  return (
    <div className={estilos.plan}>
      <p className={estilos.advertencia} role="note">
        {plan.advertencia}
      </p>

      {plan.soluciones.length > 0 ? (
        <section aria-label="Qué hacer">
          <h4 className={estilos.subtitulo}>Qué hacer primero</h4>
          <ul className={estilos.soluciones}>
            {plan.soluciones.map((s, i) => (
              <li key={i}>
                <strong>{s.problema}</strong>
                <span>{s.propuesta}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Condiciones de tu negocio">
        <h4 className={estilos.subtitulo}>Lo que activa trámites en tu negocio</h4>
        <ul className={estilos.condiciones}>
          {plan.condiciones
            .filter((c) => c.estado !== "no")
            .map((c) => (
              <li key={c.id} className={estilos[`cond_${c.estado}`]} title={c.justificacion}>
                {ETIQUETA_CONDICION[c.id] ?? c.id}: <strong>{ESTADO[c.estado]}</strong>
              </li>
            ))}
        </ul>
        {noAplican.length > 0 ? (
          <p className={estilos.noAplican}>
            No aplican a tu negocio: {noAplican.map((c) => ETIQUETA_CONDICION[c.id] ?? c.id).join(", ")}. Si no es así,
            cuéntalo en tu descripción.
          </p>
        ) : null}
      </section>

      <section aria-label="Pasos en orden">
        <h4 className={estilos.subtitulo}>Pasos, en orden</h4>
        <ol className={estilos.pasos}>
          {plan.pasos.map((p, i) => (
            <Paso key={p.id} paso={p} n={i + 1} />
          ))}
        </ol>
      </section>

      {plan.consultaDOM ? (
        <section aria-label="Consulta a la DOM" className={estilos.consulta}>
          <h4 className={estilos.subtitulo}>Borrador de consulta a la DOM</h4>
          <p className={estilos.consultaTexto}>{plan.consultaDOM.texto}</p>
          <CopiarConsulta texto={plan.consultaDOM.texto} />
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
          Qué necesito para abrir aquí
        </button>
      ) : null}
      {estado.tipo === "cargando" ? <p className={estilos.cargando}>Armando tu plan de trámites…</p> : null}
      {estado.tipo === "error" ? <p className={estilos.error}>{estado.mensaje}</p> : null}
      {estado.tipo === "listo" ? (
        <>
          <div className={estilos.cabecera}>
            <h3 className={estilos.titulo}>Qué necesitas para abrir aquí</h3>
            <button type="button" className={estilos.botonSecundario} onClick={() => setEstado({ tipo: "cerrado" })}>
              Cerrar
            </button>
          </div>
          <VistaPlan plan={estado.plan} />
        </>
      ) : null}
    </section>
  );
}

export { VistaPlan };
