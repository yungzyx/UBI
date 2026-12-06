import { CATALOGO_FACTORES, FACTORES, FACTORES_BASE, type FichaFactor } from "./factores";

const TITULO_GRUPO: Record<FichaFactor["grupo"], string> = {
  publico: "Tu público",
  lugares: "Lugares cerca que te traen clientes",
  calle: "La calle y el barrio",
  local: "El local",
  acceso: "Cómo llegan tus clientes",
  costo: "Lo que cuesta",
};

const ORDEN_GRUPOS = Object.keys(TITULO_GRUPO) as FichaFactor["grupo"][];

/** docs/FACTORES.md: qué mide cada factor, qué incluye, a quién le sirve y de dónde sale el dato. */
export function generarFactoresMd(): string {
  const lineas: string[] = [
    "# Catálogo de factores de UBI",
    "",
    "<!-- Generado desde src/lib/factores.ts. No editar a mano: correr `bun scripts/factores-md.ts` o `ACTUALIZAR_DOCS=1 npx vitest run tests/factores-doc.test.ts`. -->",
    "",
    `UBI evalúa cada zona con ${FACTORES.length} factores. Para cada negocio, la IA elige los que importan y cuánto pesa cada uno; el código mide cada factor con datos reales y arma el ranking.`,
    "",
    `- Los ${FACTORES_BASE.length} factores de base (${FACTORES_BASE.map((f) => `\`${f}\``).join(", ")}) llevan parámetros que elige la IA (públicos, tipos de lugar, radio, sentido de la competencia).`,
    "- Los demás tienen fijo lo que incluyen y el radio: la IA solo decide si aplican y cuánto pesan.",
    "- La normativa no es un factor: se aplica siempre como filtro. Si el Plan Regulador no permite el giro, la zona se descarta.",
    "",
  ];

  for (const grupo of ORDEN_GRUPOS) {
    const factores = FACTORES.filter((f) => CATALOGO_FACTORES[f].grupo === grupo);
    if (factores.length === 0) continue;
    lineas.push(`## ${TITULO_GRUPO[grupo]}`, "");
    for (const f of factores) {
      const ficha = CATALOGO_FACTORES[f];
      lineas.push(
        `### ${ficha.nombre} (\`${f}\`)`,
        "",
        `- **Qué mide:** ${ficha.pregunta}`,
        `- **Incluye:** ${ficha.incluye.join(", ")}`,
        `- **Le sirve a:** ${ficha.sirveA.join(", ")}`,
        `- **Dato:** ${ficha.fuente}`,
        "",
      );
    }
  }

  return lineas.join("\n");
}
