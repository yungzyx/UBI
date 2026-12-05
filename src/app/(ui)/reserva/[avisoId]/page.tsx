import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buscarAvisoConSello } from "@/components/marketplace/avisos";
import { formatoCLP } from "@/components/marketplace/formato";
import { BannerDemo, FormularioReserva, ResumenAviso } from "@/components/marketplace/reserva";
import s from "@/components/marketplace/reserva/reserva.module.css";
import { MONTO_RESERVA_CLP } from "@/lib/pagos";
import { leerConsulta, type ParamsBusqueda } from "../consulta";

export const metadata: Metadata = { title: "Reservar visita · UBI" };

interface Props {
  params: Promise<{ avisoId: string }>;
  searchParams: Promise<ParamsBusqueda>;
}

export default async function PaginaReserva({ params, searchParams }: Props) {
  const { avisoId } = await params;
  const consulta = leerConsulta(await searchParams);
  const aviso = buscarAvisoConSello(decodeURIComponent(avisoId), consulta);
  if (!aviso) notFound();
  const giro = consulta.giro;
  const permitido = giro ? aviso.sello.girosPermitidos.includes(giro) : false;

  return (
    <main className={s.pagina}>
      <div className={s.contenedor}>
        <Link href="/" className={s.volver}>
          ← Volver a los resultados
        </Link>
        <BannerDemo />
        <h1 className={s.titulo}>Reservar visita</h1>
        <div className={s.columnas}>
          <ResumenAviso aviso={aviso} giro={consulta.giro} />
          <section className={s.tarjetaPago}>
            <p className={s.sobretitulo}>Reserva de visita</p>
            <p className={s.monto}>{formatoCLP(MONTO_RESERVA_CLP)}</p>
            <ul className={s.explicacion}>
              <li>Confirma ante el propietario que tu interés es real.</li>
              <li>Se descuenta del primer arriendo si cierras el contrato.</li>
              <li>El propietario o corredor recibe tu contacto y el informe UBI de este local.</li>
            </ul>
            {giro && permitido ? (
              <FormularioReserva avisoId={aviso.id} giro={giro} montoCLP={MONTO_RESERVA_CLP} />
            ) : (
              <p className={s.bloqueo} role="alert">
                {giro
                  ? `El Sello UBI de este local no permite tu giro (zona ${aviso.sello.zonaPRC}): no se puede reservar.`
                  : "Falta tu giro: vuelve a los resultados y elige el local desde tu análisis."}
              </p>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
