import { resultadoAnalisisMock } from "@/lib/mock";

export async function POST() {
  return Response.json(resultadoAnalisisMock);
}
