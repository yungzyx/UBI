// Precarga las referencias de costo del evaluador en data/costo/. El evaluador usa referencias.json
// (SII vía Croma) y, en las zonas sin roles cerca, referencias-avisos.json.
// Uso:
//   node scripts/datos/costo.ts avisos [ruta]   respaldo: arriendo por m² de los avisos → data/costo/referencias-avisos.json
//                                               (por defecto data/avisos.geojson; acepta también un arreglo de Aviso)
//   CROMA_API_KEY=... node scripts/datos/costo.ts croma [--llamadas 300] [--desde 1] [--max-manzana 3000]
//                                               principal: avalúo SII vía Croma, muestreo de roles de Providencia → data/costo/referencias.json
// El modo croma guarda cada rol consultado en data/costo/croma-roles.json y no vuelve a
// consultar los que ya están ahí (cada consulta gasta créditos).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

const DATA = join(import.meta.dirname, "..", "..", "data");
const SALIDA_CROMA = join(DATA, "costo", "referencias.json");
const SALIDA_AVISOS = join(DATA, "costo", "referencias-avisos.json");
const ROLES = join(DATA, "costo", "croma-roles.json");
const COMUNA_SII = "15103";
const hoy = () => new Date().toISOString().slice(0, 10);

interface Fuente {
  nombre: string;
  detalle?: string;
  url?: string;
  fecha: string;
}

interface PuntoCosto {
  id: string;
  coordenadas: [number, number];
  valorM2: number;
  detalle?: string;
}

export interface DatosCosto {
  tipo: "arriendo" | "avaluo";
  descripcion: string;
  unidad: string;
  datoDeEjemplo: boolean;
  fuente: Fuente;
  superficieReferenciaM2?: number;
  puntos: PuntoCosto[];
}

interface AvisoEntrada {
  id: string;
  coordenadas: [number, number];
  superficieM2: number;
  precioArriendoMensualCLP: number;
}

export interface RolCroma {
  rol: string;
  manzana: number;
  predio: number;
  encontrado: boolean;
  direccion?: string | null;
  destino?: string | null;
  lat?: number | null;
  lng?: number | null;
  avaluoTotal?: number | null;
  areaHomogenea?: string | null;
  valorUnitarioM2?: number | null;
  periodo?: string | null;
  consultado: string;
}

function mediana(valores: number[]): number {
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

function leerAvisos(json: unknown): AvisoEntrada[] {
  if (Array.isArray(json)) return json as AvisoEntrada[];
  const fc = json as { features: { geometry: { coordinates: [number, number] }; properties: Omit<AvisoEntrada, "coordenadas"> }[] };
  return fc.features.map((f) => ({ ...f.properties, coordenadas: f.geometry.coordinates }));
}

export function referenciasDesdeAvisos(json: unknown, origen: string, fecha = hoy()): DatosCosto {
  const avisos = leerAvisos(json).filter((a) => a.superficieM2 > 0 && a.precioArriendoMensualCLP > 0);
  return {
    tipo: "arriendo",
    descripcion: "Arriendo mensual por m² de los avisos",
    unidad: "CLP/m² al mes",
    datoDeEjemplo: true,
    fuente: {
      nombre: "Avisos precargados de UBI (precios: dato de ejemplo)",
      detalle: `${origen}, arriendo mensual dividido por la superficie`,
      fecha,
    },
    superficieReferenciaM2: Math.round(mediana(avisos.map((a) => a.superficieM2))),
    puntos: avisos.map((a) => ({
      id: a.id,
      coordenadas: a.coordenadas,
      valorM2: Math.round(a.precioArriendoMensualCLP / a.superficieM2),
    })),
  };
}

export function referenciasDesdeCroma(roles: RolCroma[], fecha = hoy()): DatosCosto {
  const valorPorArea = new Map<string, number>();
  for (const r of roles) {
    if (r.areaHomogenea && r.valorUnitarioM2 != null && r.valorUnitarioM2 > 0) valorPorArea.set(r.areaHomogenea, r.valorUnitarioM2);
  }
  const valorDe = (r: RolCroma) =>
    r.valorUnitarioM2 != null && r.valorUnitarioM2 > 0 ? r.valorUnitarioM2 : r.areaHomogenea ? valorPorArea.get(r.areaHomogenea) : undefined;
  const validos = roles.filter((r) => r.encontrado && r.lat != null && r.lng != null && valorDe(r) !== undefined);
  const periodo = validos.find((r) => r.periodo)?.periodo;
  return {
    tipo: "avaluo",
    descripcion: "Valor unitario del suelo del área homogénea del SII",
    unidad: "CLP/m² de terreno",
    datoDeEjemplo: false,
    fuente: {
      nombre: "SII Mapas vía Croma",
      detalle: `Avalúo fiscal${periodo ? ` ${periodo}` : ""}, valor unitario del área homogénea de ${validos.length} roles muestreados de Providencia`,
      url: "https://docs.usecroma.com/guides/chile/sii-mapas",
      fecha,
    },
    puntos: validos.map((r) => ({
      id: `rol ${r.rol}`,
      coordenadas: [r.lng as number, r.lat as number],
      valorM2: Math.round(valorDe(r) as number),
      detalle: [r.areaHomogenea, r.destino].filter(Boolean).join(", ") || undefined,
    })),
  };
}

function argumento(nombre: string, porDefecto: number): number {
  const i = process.argv.indexOf(nombre);
  return i >= 0 ? Number(process.argv[i + 1]) : porDefecto;
}

async function consultarRol(key: string, manzana: number, predio: number): Promise<RolCroma> {
  for (let intento = 1; intento <= 4; intento++) {
    const res = await fetch("https://api.croma.run/cl/sii-mapas/property/v1", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ comuna: COMUNA_SII, block: manzana, lot: predio }),
    });
    if (res.status === 429 || res.status >= 500) {
      const espera = Number(res.headers.get("retry-after") ?? 2 * intento);
      await new Promise((r) => setTimeout(r, espera * 1000));
      continue;
    }
    if (!res.ok) throw new Error(`Croma ${res.status} en ${manzana}-${predio}: ${(await res.text()).slice(0, 200)}`);
    const { data } = (await res.json()) as { data: { found: boolean; rol: string; property: Record<string, any> | null } };
    const p = data.property;
    return {
      rol: data.rol,
      manzana,
      predio,
      encontrado: data.found && p != null,
      direccion: p?.address ?? null,
      destino: p?.land_use ?? null,
      lat: p?.latitude ?? null,
      lng: p?.longitude ?? null,
      avaluoTotal: p?.appraisal_total ?? null,
      areaHomogenea: p?.homogeneous_area?.code ?? null,
      valorUnitarioM2: p?.homogeneous_area?.unit_value ?? null,
      periodo: p?.valuation_period ?? null,
      consultado: hoy(),
    };
  }
  throw new Error(`Croma no respondió para ${manzana}-${predio}`);
}

async function modoCroma() {
  const key = process.env.CROMA_API_KEY;
  if (!key) throw new Error("Falta CROMA_API_KEY en el entorno");
  const llamadas = argumento("--llamadas", 300);
  const maxManzana = argumento("--max-manzana", 3000);
  const desde = argumento("--desde", 1);
  const roles: RolCroma[] = existsSync(ROLES) ? JSON.parse(await readFile(ROLES, "utf8")) : [];
  const hechos = new Set(roles.map((r) => `${r.manzana}-${r.predio}`));
  const paso = Math.max(1, Math.floor((maxManzana - desde + 1) / llamadas));
  let usadas = 0;
  for (let manzana = desde; manzana <= maxManzana && usadas < llamadas; manzana += paso) {
    if (hechos.has(`${manzana}-1`)) continue;
    roles.push(await consultarRol(key, manzana, 1));
    usadas++;
    await writeFile(ROLES, JSON.stringify(roles, null, 1));
    if (usadas % 25 === 0) console.log(`${usadas} consultas, ${roles.filter((r) => r.encontrado).length} roles encontrados`);
  }
  return referenciasDesdeCroma(roles);
}

async function main() {
  const [modo, ruta] = process.argv.slice(2);
  await mkdir(join(DATA, "costo"), { recursive: true });
  let datos: DatosCosto;
  let salida = SALIDA_CROMA;
  if (modo === "avisos") {
    salida = SALIDA_AVISOS;
    const origen = ruta ?? join(DATA, "avisos.geojson");
    datos = referenciasDesdeAvisos(JSON.parse(await readFile(origen, "utf8")), relative(join(DATA, ".."), origen));
  } else if (modo === "croma") {
    datos = await modoCroma();
  } else {
    throw new Error("Uso: node scripts/datos/costo.ts avisos [ruta] | croma [--llamadas N] [--desde N] [--max-manzana N]");
  }
  await writeFile(salida, JSON.stringify(datos, null, 2) + "\n");
  console.log(`escrito ${relative(join(DATA, ".."), salida)}: ${datos.tipo}, ${datos.puntos.length} puntos`);
}

if (import.meta.main) await main();
