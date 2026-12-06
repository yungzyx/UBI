import { crearCalentador } from "@/lib/agentes/calentar";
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

const calentar = crearCalentador(dependenciasDemo());

// En esta misma ruta, para calentar la misma función que atiende el análisis: la página lo llama al cargar.
export async function GET() {
  return Response.json(await calentar(), { headers: { "cache-control": "no-store" } });
}
