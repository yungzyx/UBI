import type { ConsultaAvisos } from "@/components/marketplace/avisos";

export type ParamsBusqueda = Record<string, string | string[] | undefined>;

function texto(valor: string | string[] | undefined): string | undefined {
  return typeof valor === "string" && valor.trim() !== "" ? valor.trim() : undefined;
}

function numero(valor: string | string[] | undefined): number | undefined {
  const n = Number(texto(valor));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function leerConsulta(params: ParamsBusqueda): Omit<ConsultaAvisos, "zonas"> & { giro?: string } {
  return {
    giro: texto(params.giro),
    perfil: {
      presupuestoArriendoMensualCLP: numero(params.presupuesto),
      superficieMinM2: numero(params.superficieMin),
    },
  };
}
