import { resultadoAnalisisMock } from "@/lib/mock";

export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 24 }}>
      <h1>UBI</h1>
      <p>Esqueleto: respuesta mock de POST /api/analizar (dato de ejemplo).</p>
      <pre style={{ fontSize: 12, overflow: "auto" }}>{JSON.stringify(resultadoAnalisisMock, null, 2)}</pre>
    </main>
  );
}
