import type { Metadata } from "next";
import Link from "next/link";
import { PanelAvisos } from "@/components/marketplace";
import { leerConsulta, type ParamsBusqueda } from "../reserva/consulta";
import s from "./locales.module.css";

export const metadata: Metadata = { title: "Locales disponibles · UBI" };

export default async function PaginaLocales({ searchParams }: { searchParams: Promise<ParamsBusqueda> }) {
  const params = await searchParams;
  const { giro, perfil } = leerConsulta(params);
  const zonas = typeof params.zonas === "string" ? params.zonas.split(",").filter(Boolean) : [];
  return (
    <main className={s.pagina}>
      <div className={s.contenedor}>
        <Link href="/" className={s.volver}>
          ← Volver a los resultados
        </Link>
        <PanelAvisos zonas={zonas} giro={giro ?? ""} perfil={perfil} />
      </div>
    </main>
  );
}
