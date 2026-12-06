"use client";

import Link from "next/link";
import type { AvisoConSello, Perfil } from "@/lib/types";
import { calcularCalce, giroPermitido } from "@/lib/marketplace/calce";
import { DatoDeEjemplo } from "./DatoDeEjemplo";
import { FotoAviso } from "./FotoAviso";
import { OrigenAviso } from "./OrigenAviso";
import { formatoCLP, formatoM2 } from "./formato";
import { PlanTramites } from "@/components/porque/PlanTramites";
import { SelloUBI } from "./SelloUBI";
import { urlReserva } from "./urls";
import s from "./marketplace.module.css";

type PerfilCalce = Pick<Perfil, "presupuestoArriendoMensualCLP" | "superficieMinM2">;

interface Props {
  aviso: AvisoConSello;
  giro: string;
  perfil?: PerfilCalce;
  /** Con el perfil completo del análisis, la tarjeta ofrece «Qué necesito para abrir aquí». */
  tramites?: { perfil: Perfil; alternativas: { id: string; nombre?: string }[] };
}

function textoPrecio(precio: number | null, aviso: AvisoConSello, perfil?: PerfilCalce) {
  if (precio === null || !perfil?.presupuestoArriendoMensualCLP) return null;
  const exceso = Math.round((aviso.precioArriendoMensualCLP / perfil.presupuestoArriendoMensualCLP - 1) * 100);
  return exceso <= 0 ? "Arriendo dentro de tu presupuesto" : `Arriendo ${exceso}% sobre tu presupuesto`;
}

function textoSuperficie(superficie: number | null, aviso: AvisoConSello, perfil?: PerfilCalce) {
  if (superficie === null || !perfil?.superficieMinM2) return null;
  return aviso.superficieM2 >= perfil.superficieMinM2
    ? `Cumple tu mínimo de ${formatoM2(perfil.superficieMinM2)}`
    : `Bajo tu mínimo de ${formatoM2(perfil.superficieMinM2)}`;
}

export function TarjetaAviso({ aviso, giro, perfil, tramites }: Props) {
  const desglose = calcularCalce(aviso, perfil ?? {}, giroPermitido(aviso.sello, giro));
  const permitido = desglose.giroPermitido !== false;
  const motivos = [
    { texto: textoPrecio(desglose.precio, aviso, perfil), ok: desglose.precio === 100 },
    { texto: textoSuperficie(desglose.superficie, aviso, perfil), ok: desglose.superficie === 100 },
  ].filter((m): m is { texto: string; ok: boolean } => m.texto !== null);
  const ejemplo = aviso.datoDeEjemplo;
  const nivel = aviso.calce >= 75 ? s.calceAlto : aviso.calce >= 40 ? s.calceMedio : s.calceBajo;

  return (
    <article className={`${s.tarjeta} ${permitido ? "" : s.tarjetaBloqueada}`}>
      <FotoAviso
        src={aviso.fotos[0]}
        alt={`Foto del local en ${aviso.direccion}`}
        marca={aviso.origen ? `Foto · ${aviso.origen.portal}` : undefined}
      />
      <div className={s.tarjetaCuerpo}>
        <div className={s.tarjetaTitulo}>
          <div>
            <h3 className={s.direccion}>{aviso.direccion}</h3>
            <p className={s.uso}>
              {aviso.usoActual}
              {aviso.rolSII ? ` · Rol SII ${aviso.rolSII}` : ""} <DatoDeEjemplo visible={ejemplo} />
            </p>
          </div>
          <div className={`${s.calce} ${nivel}`} title="Calce con tu perfil, de 0 a 100">
            <span className={s.calceValor}>{aviso.calce}</span>
            <span className={s.calceEtiqueta}>calce</span>
          </div>
        </div>

        <dl className={s.datos}>
          <div>
            <dt>
              Superficie <DatoDeEjemplo visible={ejemplo} />
            </dt>
            <dd>{formatoM2(aviso.superficieM2)}</dd>
          </div>
          <div>
            <dt>
              Arriendo mensual <DatoDeEjemplo visible={ejemplo} />
            </dt>
            <dd>{formatoCLP(aviso.precioArriendoMensualCLP)}</dd>
          </div>
        </dl>

        {permitido && motivos.length > 0 && (
          <ul className={s.motivos}>
            {motivos.map((m) => (
              <li key={m.texto} className={m.ok ? s.motivoOk : s.motivoAlerta}>
                {m.texto}
              </li>
            ))}
          </ul>
        )}

        <SelloUBI sello={aviso.sello} giro={giro} />

        <OrigenAviso aviso={aviso} />

        <p className={s.contacto}>
          Contacto: {aviso.contacto} <DatoDeEjemplo visible={ejemplo} />
        </p>

        {permitido ? (
          <Link className={s.boton} href={urlReserva(aviso.id, giro, perfil)}>
            Reservar visita
          </Link>
        ) : (
          <div className={s.bloqueo}>
            <button className={s.boton} type="button" disabled>
              Reservar visita
            </button>
            <p>El Plan Regulador no permite tu giro aquí: no podrías obtener patente.</p>
          </div>
        )}

        {tramites ? (
          <PlanTramites perfil={tramites.perfil} zona={aviso.zona} avisoId={aviso.id} alternativas={tramites.alternativas} />
        ) : null}
      </div>
    </article>
  );
}
