import { cargarAvisos } from "@/components/marketplace/avisos";
import { atenderTramites } from "@/lib/agentes/endpoint-tramites";
import { crearLLM } from "@/lib/agentes/llm";
import { cargarTablaTramites } from "@/lib/tramites";
import { zonasProvidencia } from "@/lib/zonas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return atenderTramites(req, {
    llm: crearLLM(),
    obtenerZonas: zonasProvidencia,
    obtenerTabla: () => cargarTablaTramites(),
    obtenerAvisos: cargarAvisos,
  });
}
