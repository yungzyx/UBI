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
            <FormularioReserva avisoId={aviso.id} giro={consulta.giro} montoCLP={MONTO_RESERVA_CLP} />
          </section>
        </div>
      </div>
    </main>
  );
}
