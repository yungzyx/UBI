// Avisos reales de oficinas y locales en arriendo en una comuna (Providencia por defecto), extraídos con
// Firecrawl de portales inmobiliarios (Toctoc y Chilepropiedades), para el demo del marketplace. Guarda el
// resultado en data/avisos/<comuna>.json.
//
// Requiere FIRECRAWL_API_KEY en .env.local. Cuesta ~1 crédito por página de listado y ~5 por aviso.
// Uso:
//   node --env-file=.env.local scripts/datos/avisos-providencia.ts                 usa la caché
//   node --env-file=.env.local scripts/datos/avisos-providencia.ts --por-fuente 25 cuántos avisos por portal y tipo
//   node --env-file=.env.local scripts/datos/avisos-providencia.ts --refrescar     vuelve a extraer todo
//   node --env-file=.env.local scripts/datos/avisos-providencia.ts --comuna nunoa  otra comuna de scripts/datos/comunas.ts
//
// Contacto: se guarda lo que el aviso muestra a la vista (publicador, su ficha, enlace de WhatsApp del
// portal, enlace al aviso). No se fuerzan los botones «ver teléfono» ni se envían formularios.
// Portal Inmobiliario bloquea el acceso automatizado (pide iniciar sesión) y no se usa.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Comuna, cajaComuna, comunaDeArgs } from "./comunas.ts";

const API = "https://api.firecrawl.dev/v2/scrape";
const RAIZ = join(import.meta.dirname, "..", "..");
const CACHE = join(import.meta.dirname, ".cache-avisos");
const COMUNA = comunaDeArgs();
const SALIDA = join(RAIZ, "data", "avisos", `${COMUNA.slug}.json`);

export type TipoInmueble = "oficina" | "local";

interface Fuente {
  portal: "toctoc" | "chilepropiedades";
  tipo: TipoInmueble;
  listado: (pagina: number) => string;
  esAviso: (url: string) => boolean;
}

/**
 * Listados de una comuna. Ambos portales usan en la URL el nombre sin tildes ni eñes, igual que el slug
 * de comunas.ts (providencia, nunoa).
 */
export function fuentesDe(c: Comuna): Fuente[] {
  const s = c.slug;
  return [
    {
      portal: "toctoc",
      tipo: "oficina",
      listado: (p) => `https://www.toctoc.com/arriendo/oficina/metropolitana/${s}${p > 1 ? `?pagina=${p}` : ""}`,
      esAviso: (u) => new RegExp(`toctoc\\.com/arriendo/oficina/metropolitana/${s}/[bo]_[0-9a-f]{20,}`).test(u),
    },
    {
      portal: "toctoc",
      tipo: "local",
      listado: (p) => `https://www.toctoc.com/arriendo/local-comercial/metropolitana/${s}${p > 1 ? `?pagina=${p}` : ""}`,
      esAviso: (u) => new RegExp(`toctoc\\.com/arriendo/local-comercial/metropolitana/${s}/[bo]_[0-9a-f]{20,}`).test(u),
    },
    {
      portal: "chilepropiedades",
      tipo: "oficina",
      listado: (p) => `https://chilepropiedades.cl/propiedades/arriendo-mensual/oficina/${s}/${p - 1}`,
      esAviso: (u) => new RegExp(`chilepropiedades\\.cl/ver-publicacion/arriendo-mensual/${s}/oficina/[^/]+/\\d+$`).test(u),
    },
    {
      portal: "chilepropiedades",
      tipo: "local",
      listado: (p) => `https://chilepropiedades.cl/propiedades/arriendo-mensual/local-comercial/${s}/${p - 1}`,
      esAviso: (u) => new RegExp(`chilepropiedades\\.cl/ver-publicacion/arriendo-mensual/${s}/local-comercial/[^/]+/\\d+$`).test(u),
    },
  ];
}

export const FUENTES: Fuente[] = fuentesDe(COMUNA);

const ESQUEMA = {
  type: "object",
  properties: {
    titulo: { type: "string" },
    precio: { type: "number", description: "Monto del arriendo mensual tal como aparece" },
    moneda: { type: "string", description: "CLP o UF" },
    gastosComunesCLP: { type: "number" },
    superficieUtilM2: { type: "number" },
    superficieTotalM2: { type: "number" },
    direccion: { type: "string" },
    comuna: { type: "string" },
    latitud: { type: "number" },
    longitud: { type: "number" },
    descripcion: { type: "string" },
    fotos: { type: "array", items: { type: "string" }, description: "URLs de fotos del inmueble, no logos" },
    publicador: {
      type: "object",
      properties: {
        nombre: { type: "string" },
        tipo: { type: "string", description: "corredora, particular o inmobiliaria" },
        urlFicha: { type: "string", description: "Enlace a la página del publicador o corredora en el portal" },
        telefono: { type: "string", description: "Solo si aparece escrito en la página" },
        email: { type: "string", description: "Solo si aparece escrito en la página" },
        whatsappUrl: { type: "string", description: "Enlace de WhatsApp que muestra el aviso, si hay" },
      },
    },
    fechaPublicacion: { type: "string" },
    codigoAviso: { type: "string" },
  },
};
const INSTRUCCION =
  "Extrae los datos del aviso inmobiliario. Si un dato no aparece en la página déjalo vacío; no lo inventes. Los teléfonos ocultos tras un botón («ver teléfono») no se completan.";

async function firecrawl(cuerpo: object): Promise<{ links?: string[]; json?: Record<string, unknown>; metadata?: { creditsUsed?: number } }> {
  const clave = process.env.FIRECRAWL_API_KEY;
  if (!clave) throw new Error("Falta FIRECRAWL_API_KEY: corre con --env-file=.env.local");
  for (let intento = 1; ; intento++) {
    const res = await fetch(API, {
      method: "POST",
      headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const j = (await res.json()) as { success?: boolean; data?: never; error?: string };
    if (res.ok && j.success) return j.data ?? {};
    if (intento >= 3 || res.status === 401 || res.status === 402) throw new Error(`Firecrawl ${res.status}: ${j.error}`);
    await new Promise((ok) => setTimeout(ok, 2000 * intento));
  }
}

async function enCache<T>(clave: string, refrescar: boolean, obtener: () => Promise<T>): Promise<{ valor: T; nuevo: boolean }> {
  const archivo = join(CACHE, `${createHash("sha1").update(clave).digest("hex")}.json`);
  if (!refrescar && existsSync(archivo)) return { valor: JSON.parse(await readFile(archivo, "utf8")), nuevo: false };
  const valor = await obtener();
  await writeFile(archivo, JSON.stringify(valor));
  return { valor, nuevo: true };
}

/** Quita parámetros de seguimiento para que la misma ficha no se cuente dos veces. */
export const urlLimpia = (u: string) => u.split(/[?#]/)[0];

/** Sobre esto, un precio "en UF" es en realidad en pesos. */
export const MAXIMO_UF = 10_000;
/** Superficies menores son errores de lectura (por ejemplo, «1 m²»). */
export const SUPERFICIE_MINIMA_M2 = 5;

/** Arriendo mensual mínimo creíble para una oficina o local: bajo esto el precio se lee mal. */
export const PRECIO_MINIMO_CLP = 50_000;

/**
 * Corrige precios en pesos leídos con el punto de miles como decimal («$1.534.551» → 1,534551) y
 * descarta los que siguen siendo imposibles. En UF no se toca.
 */
export function montoCorregido(monto: number | null, moneda: "CLP" | "UF"): number | null {
  if (monto === null || moneda === "UF") return monto;
  let m = monto;
  if (m < 1000 && !Number.isInteger(m)) m = Number(String(m).replace(".", "")); // 1.534551 → 1534551
  return m >= PRECIO_MINIMO_CLP ? m : null;
}

/** Solo un contacto escrito de verdad: descarta textos de botón como «VER CORREO» o «VER TELÉFONOS». */
function contactoVisible(x: unknown, tipo: "telefono" | "email"): string | null {
  const t = typeof x === "string" ? x.trim() : "";
  const ok = tipo === "telefono" ? t.replace(/\D/g, "").length >= 8 : /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(t);
  return ok ? t : null;
}
const texto = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
const numero = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : null);

export interface AvisoExtraido {
  id: string;
  portal: Fuente["portal"];
  tipo: TipoInmueble;
  url: string;
  titulo: string | null;
  direccion: string | null;
  comuna: string | null;
  coordenadas: [number, number] | null;
  /** "aviso": las publica el portal. "geocodificada": estimadas desde la dirección (Nominatim, OSM). */
  origenCoordenadas: "aviso" | "geocodificada" | null;
  superficieM2: number | null;
  precioPublicado: { monto: number; moneda: "CLP" | "UF" } | null;
  precioArriendoMensualCLP: number | null;
  gastosComunesCLP: number | null;
  descripcion: string | null;
  fotos: string[];
  contacto: {
    publicador: string | null;
    tipoPublicador: string | null;
    urlPublicador: string | null;
    telefono: string | null;
    email: string | null;
    whatsappUrl: string | null;
    urlAviso: string;
  };
  fechaPublicacion: string | null;
  codigoAviso: string | null;
}

/** Normaliza lo que devuelve la extracción. `uf` es el valor de la UF en pesos para convertir. */
export function normalizar(
  f: Pick<Fuente, "portal" | "tipo">,
  url: string,
  j: Record<string, unknown>,
  uf: number,
): AvisoExtraido {
  const pub = (j.publicador ?? {}) as Record<string, unknown>;
  let moneda: "CLP" | "UF" = /uf/i.test(String(j.moneda ?? "")) ? "UF" : "CLP";
  // Un arriendo de más de UF 10.000 al mes (≈ $400 millones) es un monto en pesos rotulado como UF.
  if (moneda === "UF" && (numero(j.precio) ?? 0) > MAXIMO_UF) moneda = "CLP";
  const monto = montoCorregido(numero(j.precio), moneda);
  const lat = numero(Math.abs(Number(j.latitud))) ? Number(j.latitud) : null;
  const lng = numero(Math.abs(Number(j.longitud))) ? Number(j.longitud) : null;
  const fotos = Array.isArray(j.fotos)
    ? [...new Set((j.fotos as unknown[]).filter((x): x is string => typeof x === "string" && /^https?:\/\//.test(x)))]
    : [];
  const absoluta = (u: string | null) => (u ? new URL(u, url).toString() : null);
  return {
    id: `${f.portal}-${createHash("sha1").update(url).digest("hex").slice(0, 12)}`,
    portal: f.portal,
    tipo: f.tipo,
    url,
    titulo: texto(j.titulo),
    direccion: texto(j.direccion),
    comuna: texto(j.comuna),
    coordenadas: lat !== null && lng !== null ? [Number(lng.toFixed(6)), Number(lat.toFixed(6))] : null,
    origenCoordenadas: lat !== null && lng !== null ? "aviso" : null,
    superficieM2: [numero(j.superficieUtilM2), numero(j.superficieTotalM2)].find((m) => m !== null && m >= SUPERFICIE_MINIMA_M2) ?? null,
    precioPublicado: monto ? { monto, moneda } : null,
    precioArriendoMensualCLP: monto ? Math.round(moneda === "UF" ? monto * uf : monto) : null,
    gastosComunesCLP: numero(j.gastosComunesCLP),
    descripcion: texto(j.descripcion),
    fotos,
    contacto: {
      publicador: texto(pub.nombre),
      tipoPublicador: texto(pub.tipo)?.toLowerCase() ?? null,
      urlPublicador: absoluta(texto(pub.urlFicha)),
      telefono: contactoVisible(pub.telefono, "telefono"),
      email: contactoVisible(pub.email, "email"),
      whatsappUrl: absoluta(texto(pub.whatsappUrl)),
      urlAviso: url,
    },
    fechaPublicacion: texto(j.fechaPublicacion),
    codigoAviso: texto(j.codigoAviso),
  };
}

async function geocodificar(q: string): Promise<[number, number] | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=cl&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { "User-Agent": "UBI-hackathon-datos/1.0" } });
  if (!res.ok) return null;
  const r = (await res.json()) as { lat: string; lon: string }[];
  return r[0] ? [Number(Number(r[0].lon).toFixed(6)), Number(Number(r[0].lat).toFixed(6))] : null;
}

/** Caja de Providencia: un resultado del geocodificador fuera de ella es otra calle con el mismo nombre. */
export function dentroDeProvidencia([x, y]: [number, number]): boolean {
  return x > -70.65 && x < -70.57 && y > -33.46 && y < -33.40;
}

/** Igual que dentroDeProvidencia para cualquier comuna: caja de sus manzanas del Censo más 200 m. */
export function dentroDeComuna(punto: [number, number], c: Comuna = COMUNA): boolean {
  if (c.slug === "providencia") return dentroDeProvidencia(punto);
  const [o, s, e, n] = cajaComuna(c, 200);
  const [x, y] = punto;
  return x > o && x < e && y > s && y < n;
}

async function valorUf(): Promise<{ valor: number; fecha: string }> {
  const j = (await (await fetch("https://mindicador.cl/api/uf")).json()) as { serie: { fecha: string; valor: number }[] };
  return { valor: j.serie[0].valor, fecha: j.serie[0].fecha.slice(0, 10) };
}

async function main() {
  const refrescar = process.argv.includes("--refrescar");
  const i = process.argv.indexOf("--por-fuente");
  const porFuente = i > 0 ? Number(process.argv[i + 1]) : 25;
  await mkdir(CACHE, { recursive: true });
  const uf = (await enCache("uf", refrescar, valorUf)).valor.valor;

  let creditos = 0;
  const avisos: AvisoExtraido[] = [];
  for (const f of FUENTES) {
    // 1. URLs de avisos desde las páginas de listado.
    const urls: string[] = [];
    for (let p = 1; urls.length < porFuente && p <= 6; p++) {
      const { valor, nuevo } = await enCache(`lista:${f.listado(p)}`, refrescar, () =>
        firecrawl({ url: f.listado(p), formats: ["links"] }),
      );
      if (nuevo) creditos += valor.metadata?.creditsUsed ?? 1;
      const nuevos = [...new Set((valor.links ?? []).filter(f.esAviso).map(urlLimpia))].filter((u) => !urls.includes(u));
      if (!nuevos.length) break; // sin más páginas
      urls.push(...nuevos);
    }

    // 2. Cada aviso, con extracción estructurada.
    for (const url of urls.slice(0, porFuente)) {
      try {
        const { valor, nuevo } = await enCache(`aviso:${url}`, refrescar, () =>
          firecrawl({ url, formats: [{ type: "json", schema: ESQUEMA, prompt: INSTRUCCION }], onlyMainContent: false }),
        );
        if (nuevo) creditos += valor.metadata?.creditsUsed ?? 5;
        avisos.push(normalizar(f, url, valor.json ?? {}, uf));
      } catch (e) {
        console.warn(`  sin datos: ${url} (${(e as Error).message})`);
      }
    }
    console.log(`${f.portal} ${f.tipo}: ${urls.slice(0, porFuente).length} avisos`);
  }

  // 3. Avisos sin coordenadas: se estiman desde la dirección con Nominatim (1 consulta/s, política de OSM).
  for (const a of avisos) {
    if (a.coordenadas || !a.direccion) continue;
    const consulta = `${a.direccion}, ${COMUNA.nombre}, Región Metropolitana, Chile`;
    const { valor, nuevo } = await enCache(`geo:${consulta}`, refrescar, () => geocodificar(consulta));
    if (nuevo) await new Promise((ok) => setTimeout(ok, 1100));
    if (valor && dentroDeComuna(valor)) {
      a.coordenadas = valor;
      a.origenCoordenadas = "geocodificada";
    }
  }

  await mkdir(join(SALIDA, ".."), { recursive: true });
  await writeFile(
    SALIDA,
    JSON.stringify(
      {
        fuente: {
          nombre: "Avisos publicados en Toctoc y Chilepropiedades (extraídos con Firecrawl)",
          detalle: `Oficinas y locales en arriendo en ${COMUNA.nombre}. Precios pedidos en el aviso, no de cierre; Ubicación del aviso o, si no la trae, estimada desde la dirección con Nominatim (OpenStreetMap). UF convertida a $${uf.toLocaleString("es-CL")} (mindicador.cl). Contacto: solo lo visible en el aviso. Pueden estar desactualizados: confirmar en el aviso original.`,
          url: "https://www.toctoc.com/",
          fecha: new Date().toISOString().slice(0, 10),
        },
        avisos,
      },
      null,
      1,
    ) + "\n",
  );
  console.log(`${avisos.length} avisos → ${SALIDA} (créditos usados en esta corrida: ~${creditos})`);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await main();
