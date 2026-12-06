import { dependenciasDemo } from "@/lib/agentes/dependencias";
import { atenderAnalizar } from "@/lib/agentes/endpoint";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return atenderAnalizar(req, dependenciasDemo(), {
    planBForzado: ["1", "true"].includes(process.env.UBI_PLAN_B ?? ""),
  });
}
