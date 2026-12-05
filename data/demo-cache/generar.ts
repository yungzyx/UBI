import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { analizar } from "@/lib/agentes/analizar";
import { CASOS_DEMO_TEXTOS } from "@/lib/agentes/casos-demo";
import { crearLLM } from "@/lib/agentes/llm";
import { dependenciasDemo } from "@/lib/agentes/dependencias";

const deps = dependenciasDemo();
for (const caso of CASOS_DEMO_TEXTOS) {
  const { resultado, interprete, explicador } = await analizar(caso.texto, { ...deps, llm: crearLLM() });
  const archivo = fileURLToPath(new URL(`./${caso.id}.json`, import.meta.url));
  const contenido = {
    id: caso.id,
    texto: caso.texto,
    generadoEn: new Date().toISOString(),
    origen: { perfil: interprete.origen, explicacion: explicador.origen },
    resultado,
  };
  writeFileSync(archivo, JSON.stringify(contenido, null, 2) + "\n");
  console.log(`${caso.id}: perfil ${interprete.origen}, explicación ${explicador.origen}`);
}
