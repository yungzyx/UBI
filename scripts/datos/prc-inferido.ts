// Normativa INFERIDA de una comuna a partir de la capa de zonas del PRC del MINVU (geoportal IPT/PRC_RM_Norte
// y PRC_RM_Sur). Cada polígono trae, además de su sigla (ZONA) y nombre (NOM), dos campos de texto: usos de
// suelo permitidos (UPERM) y prohibidos (UPROH), con los tipos de la OGUC (residencial, equipamiento de
// comercio, servicios, salud…). Este script clasifica esos textos con reglas de código (sin LLM) y arma:
//   data/normativa/<slug>/prc-zonas.geojson   polígonos con su zonaPRC (la sigla)
//   data/normativa/<slug>/prc-usos.json       tabla de usos por zona y giro, con datoDeEjemplo: true
// NO es la ordenanza: no mira actividades puntuales ni condiciones de cada zona. Por eso nunca marca
// «permitido» donde el texto del MINVU deja dudas: ahí queda «ambiguo» y se deriva a la DOM.
// Uso:
//   node scripts/datos/prc-inferido.ts --comuna pudahuel              usa la copia en caché si existe
//   node scripts/datos/prc-inferido.ts --comuna pudahuel --refrescar  vuelve a consultar el geoportal
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { comunaDeArgs } from "./comunas.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const BASE = "https://geoide.minvu.cl/server/rest/services/IPT";

/** Capa de cada comuna en el geoportal del MINVU: servicio PRC_RM_<Norte|Sur> y número de capa. */
export const CAPAS: Record<string, [servicio: "Norte" | "Sur", capa: number, nombre: string]> = {
  santiago: ["Norte", 31, "PRC_Santiago"],
  maipu: ["Sur", 10, "PRC_Maipú"],
  "san-bernardo": ["Sur", 21, "PRC_San_Bernardo"],
  "cerro-navia": ["Norte", 4, "PRC_Cerro_Navia"],
  conchali: ["Norte", 5, "PRC_Conchalí"],
  "estacion-central": ["Norte", 7, "PRC_Estacion_Central"],
  huechuraba: ["Norte", 8, "PRC_Huechuraba"],
  independencia: ["Norte", 9, "PRC_Independencia"],
  "la-reina": ["Norte", 10, "PRC_La_Reina"],
  "lo-barnechea": ["Norte", 13, "PRC_Lo_Barnechea"],
  "lo-prado": ["Norte", 15, "PRC_Lo_Prado"],
  pudahuel: ["Norte", 19, "PRC_Pudahuel"],
  quilicura: ["Norte", 22, "PRC_Quilicura"],
  "quinta-normal": ["Norte", 23, "PRC_Quinta_Normal"],
  recoleta: ["Norte", 24, "PRC_Recoleta"],
  renca: ["Norte", 29, "PRC_Renca"],
  vitacura: ["Norte", 32, "PRC_Vitacura"],
  "san-ramon": ["Sur", 0, "PRC_San_Ramón"],
  cerrillos: ["Sur", 1, "PRC_Cerrillos"],
  "el-bosque": ["Sur", 2, "PRC_El_Bosque"],
  "la-cisterna": ["Sur", 4, "PRC_La_Cisterna"],
  "la-granja": ["Sur", 6, "PRC_La_Granja"],
  "la-pintana": ["Sur", 7, "PRC_La_Pintana"],
  "lo-espejo": ["Sur", 8, "PRC_Lo_Espejo"],
  macul: ["Sur", 9, "PRC_Macul"],
  "pedro-aguirre-cerda": ["Sur", 15, "PRC_Pedro_Aguirre_Cerda"],
  penalolen: ["Sur", 16, "PRC_Peñalolén"],
  "puente-alto": ["Sur", 20, "PRC_Puente_Alto"],
  "san-miguel": ["Sur", 23, "PRC_San_Miguel"],
  "san-joaquin": ["Sur", 26, "PRC_San_Joaquín"],
};

interface FeatureMinvu {
  type: "Feature";
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, string | number | null>;
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pedir(url: URL): Promise<{ features?: FeatureMinvu[] }> {
  for (let intento = 0; ; intento++) {
    const res = await fetch(url);
    if (res.ok) return (await res.json()) as { features?: FeatureMinvu[] };
    if ((res.status === 429 || res.status >= 500) && intento < 5) {
      await esperar(2000 * (intento + 1));
      continue;
    }
    throw new Error(`MINVU respondió ${res.status}`);
  }
}

async function bajar(servicio: string, capa: number): Promise<{ type: string; features: FeatureMinvu[] }> {
  const features: FeatureMinvu[] = [];
  for (let offset = 0; ; offset += 1000) {
    const url = new URL(`${BASE}/PRC_RM_${servicio}/MapServer/${capa}/query`);
    url.search = new URLSearchParams({
      where: "1=1",
      outFields: "OBJECTID,ZONA,NOM,UPERM,UPROH",
      outSR: "4326",
      orderByFields: "OBJECTID",
      resultOffset: String(offset),
      resultRecordCount: "1000",
      f: "geojson",
    }).toString();
    const pagina = await pedir(url);
    if (!pagina.features) throw new Error(`Respuesta inesperada del MINVU: ${JSON.stringify(pagina).slice(0, 300)}`);
    features.push(...pagina.features);
    if (pagina.features.length < 1000) break;
    await esperar(500);
  }
  return { type: "FeatureCollection", features };
}

// ---------------------------------------------------------------------------------------------------------
// Clasificación de los textos UPERM / UPROH
// ---------------------------------------------------------------------------------------------------------

export type Veredicto = true | false | "ambiguo";

const sinTildes = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Clases de uso de la OGUC (art. 2.1.25 y 2.1.33) que importan para los giros de UBI. */
const CLASES = {
  comercio: /comerci/,
  servicios: /servicio|oficina/,
  salud: /salud/,
  educacion: /educaci|educativ/,
  deporte: /deport/,
  esparcimiento: /esparcim|recreac/,
  residencial: /residenc|vivienda|hospedaje|habitac|hogar/,
  productiva: /productiv|industri|taller|almacen|bodeg/,
} as const;
type Clase = keyof typeof CLASES;

/** Giro de UBI → clases de equipamiento donde cae (basta que una esté permitida) y si trae alcohol. */
const GIROS: Record<string, { clases: Clase[]; alcohol?: boolean; nombres?: RegExp }> = {
  restaurante: { clases: ["comercio"], nombres: /restaurant|fuente.? de soda/ },
  cafeteria: { clases: ["comercio"], nombres: /fuente.? de soda|cafe/ },
  jardin_infantil: { clases: ["educacion"], nombres: /jardin|sala cuna|prebasica/ },
  bar: { clases: ["comercio", "esparcimiento"], alcohol: true, nombres: /\bbar(es)?\b|discoteca|pub\b|cabaret|alcohol/ },
  botilleria: { clases: ["comercio"], alcohol: true, nombres: /botiller|alcohol/ },
  panaderia: { clases: ["comercio"], nombres: /panader|pasteler/ },
  comercio_menor: { clases: ["comercio"] },
  oficina: { clases: ["servicios"], nombres: /oficina/ },
  servicios_personales: { clases: ["servicios", "comercio"] },
  centro_medico: { clases: ["salud", "servicios"], nombres: /centro.? medico|policlinic|consultorio/ },
  veterinaria: { clases: ["salud", "servicios"], nombres: /veterinari/ },
  gimnasio: { clases: ["deporte", "esparcimiento"], nombres: /gimnasio/ },
};

type Mencion = "no" | "total" | "parcial";

/**
 * ¿El texto nombra la clase? «parcial» si la acompaña un calificativo que la restringe («comercio (algunas)»,
 * «salud (cementerio)»): ahí el MINVU solo permite o prohíbe parte de la clase y hay que ver la ordenanza.
 */
function mencion(texto: string, clase: Clase): Mencion {
  const re = new RegExp(`${CLASES[clase].source}\\w*`, "g");
  let r: Mencion = "no";
  for (const m of texto.matchAll(re)) {
    const resto = texto.slice(m.index + m[0].length, m.index + m[0].length + 40);
    // «comercio (algunas actividades)», «salud (cementerio)», «comercio, solo vecinal»: solo una parte de la clase.
    if (/^\s*\(|^\s*(solo|algun|excepto|salvo)/.test(resto)) return "parcial";
    r = "total";
  }
  return r;
}

const CATCHALL_PROHIBIDO = /resto|todo|todos|no mencionad|no indicad|no senalad|se prohib|no expresamente/;
const SOLO_VERDE = /area.? verde|espacio.? publico|parque|plaza|bien(es)? nacional/;
const EQUIPAMIENTO = /equipamiento|comerci|servicio|salud|educaci|deport|esparcim|seguridad|cultura|culto|social|cientific|oficina/;

export interface ZonaMinvu {
  zona: string;
  nombre: string;
  uperm: string;
  uproh: string;
}

export interface Clasificacion {
  veredicto: Veredicto;
  porque: string;
}

/** Decide un giro en una zona a partir de los textos del MINVU. */
export function clasificar(giro: string, z: ZonaMinvu): Clasificacion {
  const cfg = GIROS[giro];
  const perm = sinTildes(z.uperm);
  const proh = sinTildes(z.uproh);

  if (!perm.trim()) return { veredicto: "ambiguo", porque: "La capa del MINVU no informa los usos permitidos de esta zona." };
  if (/se rige por 2\.1\.(30|31)|2\.1\.(30|31)\.? de la ordenanza/.test(perm)) {
    return { veredicto: false, porque: "Zona de áreas verdes o espacio público: se rige por la OGUC (art. 2.1.30 o 2.1.31), que no admite este uso." };
  }
  if (/declaratoria de utilidad publica|afectos? a utilidad publica/.test(perm)) {
    return { veredicto: "ambiguo", porque: "Terreno afecto a declaratoria de utilidad pública: su uso depende de la ordenanza." };
  }

  const equipa = EQUIPAMIENTO.test(perm);
  const residencial = CLASES.residencial.test(perm);
  const soloVerde = SOLO_VERDE.test(perm) && !equipa && !residencial;

  // Jardín infantil: la OGUC (art. 2.1.24) lo admite siempre donde hay uso residencial o cualquier equipamiento.
  if (giro === "jardin_infantil") {
    if (cfg.nombres?.test(proh) && !cfg.nombres.test(perm)) return { veredicto: false, porque: "La capa del MINVU prohíbe expresamente este uso en la zona." };
    if (residencial || (equipa && mencion(perm, "educacion") !== "no") || /equipamiento/.test(perm)) {
      return {
        veredicto: true,
        porque: "Los jardines infantiles se entienden siempre admitidos donde hay uso residencial o equipamiento (OGUC art. 2.1.24) y el MINVU no los prohíbe aquí.",
      };
    }
    if (soloVerde || !equipa) return { veredicto: false, porque: "Zona de áreas verdes o espacio público, sin uso residencial ni de equipamiento." };
    return { veredicto: "ambiguo", porque: "El MINVU no precisa el equipamiento de educación de esta zona." };
  }

  if (soloVerde) return { veredicto: false, porque: "Zona de áreas verdes o espacio público: el MINVU no permite uso de equipamiento privado." };

  // Para cada clase donde cae el giro: permitida / prohibida, total o parcial.
  const estados = cfg.clases.map((c) => ({ c, p: mencion(perm, c), x: mencion(proh, c) }));
  const nombraGiro = cfg.nombres ? cfg.nombres.test(proh) : false;
  const generico = /equipamiento/.test(perm) && estados.every((e) => e.p === "no");
  const hayLista = estados.some((e) => e.p !== "no") || [...Object.keys(CLASES)].some((c) => mencion(perm, c as Clase) !== "no");

  // 1) Alguna clase permitida sin restricción visible.
  const libre = estados.find((e) => e.p === "total" && e.x === "no");
  // 2) Permitida pero con algo prohibido dentro de la misma clase.
  const conRestriccion = estados.find((e) => e.p !== "no" && e.x !== "no");
  const mixta = estados.find((e) => e.p === "parcial");
  const todasProhibidas = estados.every((e) => e.p === "no" && e.x !== "no");

  if (cfg.alcohol) {
    if (libre || conRestriccion || mixta || generico) {
      if (nombraGiro) return { veredicto: false, porque: "El MINVU prohíbe en la zona bares, discotecas o expendio de bebidas alcohólicas." };
      return {
        veredicto: "ambiguo",
        porque: "Se permite el comercio, pero los locales con alcohol suelen tener restricciones propias (ordenanza y patente de alcoholes) que la capa no detalla.",
      };
    }
    if (todasProhibidas || (hayLista && estados.every((e) => e.p === "no"))) return { veredicto: false, porque: "La capa del MINVU no permite el equipamiento de comercio en esta zona." };
    return { veredicto: "ambiguo", porque: "La capa del MINVU no deja claro si el comercio con alcohol se permite en esta zona." };
  }

  if (nombraGiro && !cfg.nombres?.test(perm)) return { veredicto: false, porque: "La capa del MINVU prohíbe expresamente este uso en la zona." };
  if (libre && !nombraGiro) {
    return {
      veredicto: true,
      porque: "La capa del MINVU permite esta clase de equipamiento y no la prohíbe en la zona. La ordenanza puede fijar condiciones o actividades excluidas.",
    };
  }
  if (conRestriccion || mixta) {
    return { veredicto: "ambiguo", porque: "La clase de uso está permitida solo en parte («algunas actividades»); depende de la ordenanza o de la DOM." };
  }
  if (generico) {
    return { veredicto: "ambiguo", porque: "El MINVU permite «equipamiento» sin detallar las clases; hay que ver la ordenanza." };
  }
  if (estados.every((e) => e.p === "no")) {
    if (hayLista || CATCHALL_PROHIBIDO.test(proh) || estados.some((e) => e.x !== "no")) {
      return { veredicto: false, porque: "Entre los usos permitidos que informa el MINVU no está esta clase de equipamiento." };
    }
    return { veredicto: "ambiguo", porque: "La capa del MINVU no detalla los usos de esta zona." };
  }
  return { veredicto: "ambiguo", porque: "Los textos de usos permitidos y prohibidos del MINVU no permiten decidir." };
}

// ---------------------------------------------------------------------------------------------------------

const redondear = (c: unknown): unknown =>
  Array.isArray(c) ? (typeof c[0] === "number" ? c.map((x: number) => Math.round(x * 1e6) / 1e6) : c.map(redondear)) : c;

const limpiar = (t: unknown) => String(t ?? "").replace(/\s+/g, " ").trim();
const corto = (t: string, n = 260) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

async function main() {
  const comuna = comunaDeArgs();
  const capa = CAPAS[comuna.slug];
  if (!capa) throw new Error(`No hay capa del MINVU registrada para ${comuna.slug}`);
  const [servicio, numero, nombreCapa] = capa;
  const refrescar = process.argv.includes("--refrescar");
  const CACHE = join(import.meta.dirname, ".cache-prc-inferido", `${comuna.slug}.geojson`);
  const DIR = join(RAIZ, "data", "normativa", comuna.slug);
  const hoy = new Date().toISOString().slice(0, 10);

  let crudo: { features: FeatureMinvu[] };
  if (!refrescar && existsSync(CACHE)) crudo = JSON.parse(await readFile(CACHE, "utf8"));
  else {
    crudo = await bajar(servicio, numero);
    await mkdir(join(CACHE, ".."), { recursive: true });
    await writeFile(CACHE, JSON.stringify(crudo));
  }

  // Un código de zona puede traer textos distintos en polígonos distintos: cada variante es una zona de la tabla.
  const variantes = new Map<string, string>(); // "ZONA|texto" → código final
  const contador = new Map<string, number>();
  const zonas: ZonaMinvu[] = [];
  const features = crudo.features
    .filter((f) => f.geometry)
    .map((f) => {
      const zona = limpiar(f.properties.ZONA) || "S/C";
      const nombre = limpiar(f.properties.NOM) || zona;
      const uperm = limpiar(f.properties.UPERM);
      const uproh = limpiar(f.properties.UPROH);
      const clave = `${zona}|${uperm}|${uproh}`;
      let codigo = variantes.get(clave);
      if (!codigo) {
        const n = (contador.get(zona) ?? 0) + 1;
        contador.set(zona, n);
        codigo = n === 1 ? zona : `${zona} (${n})`;
        variantes.set(clave, codigo);
        zonas.push({ zona: codigo, nombre, uperm, uproh });
      }
      return {
        type: "Feature",
        geometry: { type: f.geometry!.type, coordinates: redondear(f.geometry!.coordinates) },
        properties: { zonaMinvu: zona, uso: zona, edificacion: "", zonaPRC: codigo, nombre: `${zona} ${nombre}`.trim() },
      };
    });

  const url = `${BASE}/PRC_RM_${servicio}/MapServer/${numero}`;
  const giros = JSON.parse(await readFile(join(RAIZ, "data", "normativa", "la-florida", "prc-usos.json"), "utf8")).giros as unknown[];
  const tabla = {
    version: 1,
    comuna: comuna.nombre,
    datoDeEjemplo: true,
    fuente: {
      nombre: `MINVU, IDE: capa de zonas del PRC de ${comuna.nombre} (${nombreCapa}), campos de usos permitidos y prohibidos`,
      detalle:
        `NORMATIVA INFERIDA: no se leyó la ordenanza local. Se clasificaron con reglas de código los textos de usos de suelo permitidos y prohibidos que el MINVU publica por zona (tipos de uso de la OGUC art. 2.1.25 y 2.1.33: residencial, equipamiento de comercio, servicios, salud, educación, deporte…). ` +
        `Solo se marca «permitido» o «prohibido» cuando esos textos lo dicen sin calificativos; con «algunas actividades», «ver ordenanza» o alcohol queda «ambiguo» y se deriva a la Dirección de Obras Municipales (DOM). ` +
        `Confirmar siempre con la DOM de ${comuna.nombre} antes de decidir.`,
      url,
      fecha: hoy,
    },
    giros,
    zonas: zonas.map((z) => ({
      codigo: z.zona,
      nombre: corto(z.nombre, 120),
      usos: Object.keys(GIROS).map((giro) => {
        const { veredicto, porque } = clasificar(giro, z);
        const cita = `Usos permitidos según el MINVU: «${corto(z.uperm || "sin información")}»${z.uproh ? ` Prohibidos: «${corto(z.uproh, 200)}»` : ""}`;
        return {
          giro,
          permitido: veredicto,
          razon: `Inferido de la capa del MINVU (no de la ordenanza): ${porque} ${cita}. Confirmar con la DOM.`,
          articulo: `Capa PRC ${comuna.nombre} (MINVU), zona ${z.zona}`,
        };
      }),
    })),
  };

  await mkdir(DIR, { recursive: true });
  await writeFile(join(DIR, "prc-zonas.geojson"), JSON.stringify({ type: "FeatureCollection", features }) + "\n");
  await writeFile(join(DIR, "prc-usos.json"), JSON.stringify(tabla, null, 1) + "\n");

  const cuenta = { true: 0, false: 0, ambiguo: 0 } as Record<string, number>;
  for (const z of tabla.zonas) for (const u of z.usos) cuenta[String(u.permitido)]++;
  console.log(
    `${comuna.nombre}: ${features.length} polígonos, ${zonas.length} zonas; reglas permitido ${cuenta.true} · prohibido ${cuenta.false} · ambiguo ${cuenta.ambiguo}`,
  );
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await main();
