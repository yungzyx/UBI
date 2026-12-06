import { z } from "zod";
import { buscarAvisoConSello } from "@/components/marketplace/avisos";
import { MONTO_RESERVA_CLP, type Reserva } from "@/lib/pagos";

const solicitud = z.object({
  avisoId: z.string().min(1),
  giro: z.string().trim().min(1),
  nombre: z.string().trim().min(2),
  email: z.email(),
  telefono: z.string().trim().min(8),
  mensaje: z.string().trim().max(500).optional(),
});

function codigoDemo(): string {
  return `UBI-DEMO-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
}

export async function POST(request: Request) {
  const parsed = solicitud.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Datos de contacto inválidos", detalle: z.flattenError(parsed.error) }, { status: 400 });
  }
  const aviso = buscarAvisoConSello(parsed.data.avisoId, { giro: parsed.data.giro });
  if (!aviso) {
    return Response.json({ error: "Aviso no encontrado" }, { status: 404 });
  }
  if (!aviso.sello.girosPermitidos.includes(parsed.data.giro)) {
    return Response.json(
      { error: "El Sello UBI de este local no permite el giro", zonaPRC: aviso.sello.zonaPRC },
      { status: 409 },
    );
  }
  const reserva: Reserva = {
    codigo: codigoDemo(),
    avisoId: parsed.data.avisoId,
    montoCLP: MONTO_RESERVA_CLP,
    modo: "demostracion",
    estado: "confirmada",
  };
  return Response.json(reserva, { status: 201 });
}
