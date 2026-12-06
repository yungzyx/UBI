import { dependenciasDemo } from "@/lib/agentes/dependencias";
import { atenderAnalizarStream } from "@/lib/agentes/endpoint-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// El análisis con todas las comunas y los textos del LLM puede pasar de los 10 s por defecto.
export const maxDuration = 60;

export async function POST(req: Request) {
  return atenderAnalizarStream(req, dependenciasDemo(), {
    planBForzado: ["1", "true"].includes(process.env.UBI_PLAN_B ?? ""),
  });
}
