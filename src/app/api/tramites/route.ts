import { buscarAviso } from "@/components/marketplace/avisos";
import { atenderTramites } from "@/lib/agentes/endpoint-tramites";
import { crearLLM } from "@/lib/agentes/llm";
import { cargarTablaTramites } from "@/lib/tramites";
import { zonasUBI } from "@/lib/zonas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return atenderTramites(req, {
    llm: crearLLM(),
    obtenerZonas: zonasUBI,
    obtenerTabla: () => cargarTablaTramites(),
    obtenerAvisos: () => [],
    obtenerAviso: buscarAviso,
  });
}
