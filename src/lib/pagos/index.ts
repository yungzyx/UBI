export const MONTO_RESERVA_CLP = 10_000;

export type ModoPago = "demostracion" | "sandbox";

export interface Reserva {
  codigo: string;
  avisoId: string;
  montoCLP: number;
  modo: ModoPago;
  estado: "confirmada";
}
