import { z } from "zod";
import { buscarAvisosConSello } from "@/components/marketplace/avisos";

const listaIds = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined));
const montoOpcional = z.coerce.number().positive().optional();

const consulta = z.object({
  giro: z.string().trim().min(1).optional(),
  zonas: listaIds,
  presupuesto: montoOpcional,
  superficieMin: montoOpcional,
  radio: montoOpcional,
});

export function GET(request: Request) {
  const params = Object.fromEntries(
    [...new URL(request.url).searchParams].filter(([, valor]) => valor.trim() !== ""),
  );
  const parsed = consulta.safeParse(params);
  if (!parsed.success) {
    return Response.json({ error: "Parámetros inválidos", detalle: z.flattenError(parsed.error) }, { status: 400 });
  }
  const { giro, zonas, presupuesto, superficieMin, radio } = parsed.data;
  return Response.json(
    buscarAvisosConSello({
      giro,
      zonas,
      radioM: radio,
      perfil: { presupuestoArriendoMensualCLP: presupuesto, superficieMinM2: superficieMin },
    }),
  );
}
