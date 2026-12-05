import type { Perfil } from "@/lib/types";

type PerfilCalce = Pick<Perfil, "presupuestoArriendoMensualCLP" | "superficieMinM2">;

export function parametrosPerfil(giro: string | undefined, perfil?: PerfilCalce): URLSearchParams {
  const params = new URLSearchParams();
  if (giro) params.set("giro", giro);
  if (perfil?.presupuestoArriendoMensualCLP) params.set("presupuesto", String(perfil.presupuestoArriendoMensualCLP));
  if (perfil?.superficieMinM2) params.set("superficieMin", String(perfil.superficieMinM2));
  return params;
}

export function urlReserva(avisoId: string, giro: string | undefined, perfil?: PerfilCalce): string {
  const qs = parametrosPerfil(giro, perfil).toString();
  return `/reserva/${encodeURIComponent(avisoId)}${qs ? `?${qs}` : ""}`;
}
