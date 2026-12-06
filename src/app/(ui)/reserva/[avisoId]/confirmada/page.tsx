import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buscarAvisoConSello } from "@/components/marketplace/avisos";
import { formatoCLP } from "@/components/marketplace/formato";
import { BannerDemo } from "@/components/marketplace/reserva";
import s from "@/components/marketplace/reserva/reserva.module.css";
import { SelloUBI } from "@/components/marketplace/SelloUBI";
import { MONTO_RESERVA_CLP } from "@/lib/pagos";
import { leerConsulta, type ParamsBusqueda } from "../../consulta";
import { Icono } from "@/components/ui/Icono";

export const metadata: Metadata = { title: "Reserva confirmada · UBI" };

interface Props {
  params: Promise<{ avisoId: string }>;
  searchParams: Promise<ParamsBusqueda & { codigo?: string | string[] }>;
}

export default async function PaginaConfirmada({ params, searchParams }: Props) {
  const { avisoId } = await params;
  const busqueda = await searchParams;
  const consulta = leerConsulta(busqueda);
  const aviso = buscarAvisoConSello(decodeURIComponent(avisoId), consulta);
  if (!aviso) notFound();
  const codigo = typeof busqueda.codigo === "string" ? busqueda.codigo : "UBI-DEMO";

  return (
    <main className={s.pagina}>
      <div className={`${s.contenedor} ${s.angosto}`}>
        <BannerDemo />
        <section className={s.confirmacion}>
          <div className={s.check} aria-hidden>
            <Icono nombre="check" />
          </div>
          <h1 className={s.titulo}>Reserva de visita confirmada</h1>
          <p className={s.bajada}>
            Pagaste {formatoCLP(MONTO_RESERVA_CLP)} en modo demostración. El propietario recibe tu contacto y el
            informe UBI de este local para coordinar la visita.
          </p>
          <dl className={s.comprobante}>
            <div>
              <dt>Código</dt>
              <dd>{codigo}</dd>
            </div>
            <div>
              <dt>Local</dt>
              <dd>{aviso.direccion}</dd>
            </div>
            <div>
              <dt>Monto</dt>
              <dd>{formatoCLP(MONTO_RESERVA_CLP)} · descontable del arriendo</dd>
            </div>
            <div>
              <dt>Estado</dt>
              <dd>Confirmada (modo demostración)</dd>
            </div>
          </dl>
          <SelloUBI sello={aviso.sello} giro={consulta.giro} />
          <Link href="/" className={s.pagarSecundario}>
            Volver a UBI
          </Link>
        </section>
      </div>
    </main>
  );
}
