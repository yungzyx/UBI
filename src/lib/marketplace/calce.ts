import type { Aviso, Perfil, SelloUBI } from "@/lib/types";

export const TOLERANCIA_PRECIO = 0.5;
export const TOLERANCIA_SUPERFICIE = 0.5;

export interface DesgloseCalce {
  calce: number;
  precio: number | null;
  superficie: number | null;
  giroPermitido: boolean | null;
}

export function puntajePrecio(precioCLP: number, presupuestoCLP?: number): number | null {
  if (!presupuestoCLP || presupuestoCLP <= 0) return null;
  const exceso = precioCLP / presupuestoCLP - 1;
  if (exceso <= 0) return 100;
  if (exceso >= TOLERANCIA_PRECIO) return 0;
  return Math.round(100 * (1 - exceso / TOLERANCIA_PRECIO));
}

export function puntajeSuperficie(superficieM2: number, superficieMinM2?: number): number | null {
  if (!superficieMinM2 || superficieMinM2 <= 0) return null;
  const falta = 1 - superficieM2 / superficieMinM2;
  if (falta <= 0) return 100;
  if (falta >= TOLERANCIA_SUPERFICIE) return 0;
  return Math.round(100 * (1 - falta / TOLERANCIA_SUPERFICIE));
}

export function giroPermitido(sello: Pick<SelloUBI, "girosPermitidos">, giro?: string): boolean | null {
  if (!giro) return null;
  return sello.girosPermitidos.includes(giro);
}

export function calcularCalce(
  aviso: Pick<Aviso, "precioArriendoMensualCLP" | "superficieM2">,
  perfil: Pick<Perfil, "presupuestoArriendoMensualCLP" | "superficieMinM2">,
  permitido: boolean | null,
): DesgloseCalce {
  const precio = puntajePrecio(aviso.precioArriendoMensualCLP, perfil.presupuestoArriendoMensualCLP);
  const superficie = puntajeSuperficie(aviso.superficieM2, perfil.superficieMinM2);
  if (permitido === false) return { calce: 0, precio, superficie, giroPermitido: false };
  const partes = [precio, superficie].filter((p): p is number => p !== null);
  const calce = partes.length === 0 ? 100 : Math.round(partes.reduce((a, b) => a + b, 0) / partes.length);
  return { calce, precio, superficie, giroPermitido: permitido };
}
