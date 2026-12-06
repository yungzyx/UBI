import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { analizar } from "@/lib/agentes/analizar";
import { CASOS_DEMO_TEXTOS } from "@/lib/agentes/casos-demo";
import { crearLLM } from "@/lib/agentes/llm";
import { dependenciasDemo } from "@/lib/agentes/dependencias";

// Con los 7 factores un caso pesa ~1,7-3,3 MB con ubicación y ~1,4-3,5 MB sin ella (evidencia recortada; las
// comunas grandes, como La Florida, pesan más); el límite de Vercel es 4,5 MB.
const MAX_BYTES_CASO = 3.8 * 1024 * 1024;

// `bun data/demo-cache/generar.ts zapateria-abierta veterinaria-abierta` regenera solo esos casos.
const soloIds = process.argv.slice(2);

const deps = dependenciasDemo();
const archivos: [string, string][] = [];
for (const caso of CASOS_DEMO_TEXTOS.filter((c) => soloIds.length === 0 || soloIds.includes(c.id))) {
  const { resultado, interprete, explicador, deliberacion } = await analizar(caso.texto, { ...deps, llm: crearLLM() });
  const contenido = {
    id: caso.id,
    texto: caso.texto,
    generadoEn: new Date().toISOString(),
    origen: { perfil: interprete.origen, explicacion: explicador.origen, deliberacion: deliberacion.origen },
    resultado,
  };
  const json = JSON.stringify(contenido) + "\n";
  const bytes = Buffer.byteLength(json);
  if (bytes >= MAX_BYTES_CASO) throw new Error(`${caso.id}: ${bytes} bytes, sobre el máximo de ${MAX_BYTES_CASO}; no se escribe ningún caso`);
  if (resultado.top.length === 0) throw new Error(`${caso.id}: top vacío; no se escribe ningún caso`);
  if (deliberacion.problemas.length > 0) console.warn(`${caso.id}: deliberación`, deliberacion.problemas);
  archivos.push([fileURLToPath(new URL(`./${caso.id}.json`, import.meta.url)), json]);
  console.log(`${caso.id}: perfil ${interprete.origen}, explicación ${explicador.origen}, deliberación ${deliberacion.origen}, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
}
for (const [archivo, json] of archivos) writeFileSync(archivo, json);
