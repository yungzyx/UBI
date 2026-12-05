import { avisosMock } from "@/lib/mock";

export async function GET() {
  return Response.json(avisosMock);
}
