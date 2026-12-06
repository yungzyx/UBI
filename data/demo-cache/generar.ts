import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { analizar } from "@/lib/agentes/analizar";
import { CASOS_DEMO_TEXTOS } from "@/lib/agentes/casos-demo";
import { crearLLM } from "@/lib/agentes/llm";
import { dependenciasDemo } from "@/lib/agentes/dependencias";

// Con los 7 factores un caso con ubicación pesa ~1,7 MB; el límite de Vercel es 4,5 MB.
const MAX_BYTES_CASO = 2 * 1024 * 1024;

const deps = dependenciasDemo();
const archivos: [string, string][] = [];
for (const caso of CASOS_DEMO_TEXTOS) {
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
  if (!("ubicacion" in resultado.perfil)) throw new Error(`${caso.id}: el perfil no trae ubicación; no se escribe ningún caso`);
  if (bytes >= MAX_BYTES_CASO) throw new Error(`${caso.id}: ${bytes} bytes, sobre el máximo de ${MAX_BYTES_CASO}; no se escribe ningún caso`);
  if (deliberacion.problemas.length > 0) console.warn(`${caso.id}: deliberación`, deliberacion.problemas);
  archivos.push([fileURLToPath(new URL(`./${caso.id}.json`, import.meta.url)), json]);
  console.log(`${caso.id}: perfil ${interprete.origen}, explicación ${explicador.origen}, deliberación ${deliberacion.origen}, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
}
for (const [archivo, json] of archivos) writeFileSync(archivo, json);
