// Baja el GTFS vigente del DTPM (Directorio de Transporte Público Metropolitano: Metro, Red y trenes) y
// guarda las paradas y estaciones de una comuna y su entorno, con los servicios que pasan por cada una,
// en data/accesibilidad/<comuna>-transporte.json.
// Uso:
//   node scripts/datos/transporte-providencia.ts              usa el zip en caché si existe
//   node scripts/datos/transporte-providencia.ts --refrescar  vuelve a bajar el GTFS
//   node scripts/datos/transporte-providencia.ts --comuna nunoa   otra comuna de scripts/datos/comunas.ts
// Requiere el comando `unzip`. El zip queda en scripts/datos/.cache-gtfs/ (no se commitea).
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { type Comuna, cajaComuna, comunaDeArgs } from "./comunas.ts";

const PAGINA = "https://dtpm.cl/index.php/gtfs-vigente";
const CACHE = join(import.meta.dirname, ".cache-gtfs", "gtfs.zip");
const COMUNA = comunaDeArgs();
const SALIDA = join(import.meta.dirname, "..", "..", "data", "accesibilidad", `${COMUNA.slug}-transporte.json`);

/** Caja de Providencia más ~1 km alrededor (sur, oeste, norte, este): una parada vecina también sirve. */
export const CAJA = { sur: -33.47, oeste: -70.66, norte: -33.39, este: -70.56 };

/** Caja de búsqueda de paradas: Providencia conserva la suya; las demás, sus manzanas del Censo más 1 km. */
export function cajaTransporte(c: Comuna): typeof CAJA {
  if (c.slug === "providencia") return CAJA;
  const [oeste, sur, este, norte] = cajaComuna(c, 1000);
  return { sur, oeste, norte, este };
}

/** Punta mañana de día hábil, en segundos desde medianoche: 07:00 a 09:00. */
export const PUNTA_MANANA = { desde: 7 * 3600, hasta: 9 * 3600 };
const HORAS_PUNTA = (PUNTA_MANANA.hasta - PUNTA_MANANA.desde) / 3600;

/** "HH:MM:SS" (puede pasar de 24 h en GTFS) → segundos. */
export function segundos(hora: string): number {
  const [h, m, s] = hora.split(":").map(Number);
  return h * 3600 + m * 60 + (s || 0);
}

/**
 * Horas (s) en que un viaje pasa por una parada. Sin ventanas de frecuencia, es la hora programada.
 * Con ventanas, el viaje sale del origen cada `headway` dentro de [inicio, fin) y llega a la parada
 * `desfase` segundos después.
 */
export function horariosEnParada(
  desfase: number,
  programada: number,
  ventanas?: { inicio: number; fin: number; headway: number }[],
): number[] {
  if (!ventanas?.length) return [programada];
  const out: number[] = [];
  for (const { inicio, fin, headway } of ventanas) {
    if (!(headway > 0)) continue;
    for (let salida = inicio; salida < fin; salida += headway) out.push(salida + desfase);
  }
  return out;
}

export type Modo = "metro" | "bus" | "tren";
const MODO_POR_TIPO: Record<string, Modo> = { "1": "metro", "2": "tren", "3": "bus" };

/** Parte una línea CSV simple (el GTFS del DTPM no trae comas dentro de comillas en estas columnas). */
export function partir(linea: string): string[] {
  const out: string[] = [];
  let actual = "";
  let comillas = false;
  for (const c of linea) {
    if (c === '"') comillas = !comillas;
    else if (c === "," && !comillas) {
      out.push(actual);
      actual = "";
    } else actual += c;
  }
  out.push(actual);
  return out;
}

async function* filas(archivo: string): AsyncGenerator<Record<string, string>> {
  const proc = spawn("unzip", ["-p", CACHE, archivo]);
  let cab: string[] | undefined;
  for await (const linea of createInterface({ input: proc.stdout })) {
    const l = linea.replace(/^﻿/, "").trimEnd();
    if (!l) continue;
    const v = partir(l);
    if (!cab) {
      cab = v;
      continue;
    }
    yield Object.fromEntries(cab.map((k, i) => [k, v[i] ?? ""]));
  }
}

async function bajar() {
  const html = await (await fetch(PAGINA, { headers: { "User-Agent": "Mozilla/5.0 (UBI datos)" } })).text();
  const ruta = html.match(/href="([^"]*GTFS[^"]*\.zip)"/i)?.[1];
  if (!ruta) throw new Error("No encontré el enlace al GTFS en la página del DTPM");
  const url = new URL(ruta, PAGINA).toString();
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (UBI datos)" } });
  if (!res.ok) throw new Error(`DTPM respondió ${res.status}`);
  await mkdir(join(CACHE, ".."), { recursive: true });
  await writeFile(CACHE, Buffer.from(await res.arrayBuffer()));
  console.log(`GTFS bajado de ${url}`);
}

async function main() {
  if (process.argv.includes("--refrescar") || !existsSync(CACHE)) await bajar();

  let feed: Record<string, string> = {};
  for await (const f of filas("feed_info.txt")) feed = f;

  // Paradas: las de andén se agrupan en su estación (parent_station).
  const paradas = new Map<string, { nombre: string; lat: number; lon: number; padre?: string }>();
  for await (const s of filas("stops.txt")) {
    paradas.set(s.stop_id, {
      nombre: s.stop_name,
      lat: Number(s.stop_lat),
      lon: Number(s.stop_lon),
      padre: s.parent_station || undefined,
    });
  }
  const raiz = (id: string) => paradas.get(id)?.padre ?? id;
  const caja = cajaTransporte(COMUNA);
  const enCaja = (id: string) => {
    const p = paradas.get(raiz(id));
    return !!p && p.lat >= caja.sur && p.lat <= caja.norte && p.lon >= caja.oeste && p.lon <= caja.este;
  };

  const rutas = new Map<string, { nombre: string; modo: Modo }>();
  for await (const r of filas("routes.txt")) {
    rutas.set(r.route_id, { nombre: r.route_short_name || r.route_long_name, modo: MODO_POR_TIPO[r.route_type] ?? "bus" });
  }
  // Día hábil tipo: los calendarios que operan el martes (L y LJ en el feed del DTPM).
  const habiles = new Set<string>();
  for await (const c of filas("calendar.txt")) if (c.tuesday === "1") habiles.add(c.service_id);

  const rutaDeViaje = new Map<string, string>();
  const viajesHabiles = new Set<string>();
  for await (const t of filas("trips.txt")) {
    rutaDeViaje.set(t.trip_id, t.route_id);
    if (habiles.has(t.service_id)) viajesHabiles.add(t.trip_id);
  }

  // Viajes por frecuencia: cada ventana [inicio, fin) repite el viaje cada `headway` segundos.
  const ventanas = new Map<string, { inicio: number; fin: number; headway: number }[]>();
  for await (const f of filas("frequencies.txt")) {
    const lista = ventanas.get(f.trip_id) ?? [];
    lista.push({ inicio: segundos(f.start_time), fin: segundos(f.end_time), headway: Number(f.headway_secs) });
    ventanas.set(f.trip_id, lista);
  }

  const servicios = new Map<string, Set<string>>();
  const inicioViaje = new Map<string, number>();
  const pasadas: { id: string; viaje: string; t: number }[] = [];
  for await (const st of filas("stop_times.txt")) {
    const t = segundos(st.departure_time || st.arrival_time);
    inicioViaje.set(st.trip_id, Math.min(inicioViaje.get(st.trip_id) ?? Infinity, t));
    if (!enCaja(st.stop_id)) continue;
    const ruta = rutaDeViaje.get(st.trip_id);
    if (!ruta) continue;
    const id = raiz(st.stop_id);
    if (!servicios.has(id)) servicios.set(id, new Set());
    servicios.get(id)!.add(ruta);
    if (viajesHabiles.has(st.trip_id)) pasadas.push({ id, viaje: st.trip_id, t });
  }

  // Salidas por paradero en un día hábil y en la punta mañana.
  const frecuencia = new Map<string, { dia: number; punta: number }>();
  for (const { id, viaje, t } of pasadas) {
    const f = frecuencia.get(id) ?? { dia: 0, punta: 0 };
    for (const h of horariosEnParada(t - (inicioViaje.get(viaje) ?? t), t, ventanas.get(viaje))) {
      f.dia++;
      if (h >= PUNTA_MANANA.desde && h < PUNTA_MANANA.hasta) f.punta++;
    }
    frecuencia.set(id, f);
  }

  const salida = [...servicios]
    .map(([id, rs]) => {
      const p = paradas.get(id)!;
      const lista = [...rs].map((r) => rutas.get(r)!).filter(Boolean);
      const modos = new Set(lista.map((r) => r.modo));
      const modo: Modo = modos.has("metro") ? "metro" : modos.has("tren") ? "tren" : "bus";
      return {
        id,
        nombre: p.nombre,
        modo,
        coordenadas: [Number(p.lon.toFixed(6)), Number(p.lat.toFixed(6))] as [number, number],
        servicios: [...new Set(lista.map((r) => r.nombre))].sort(),
        salidasDiaHabil: frecuencia.get(id)?.dia ?? 0,
        salidasPorHoraPunta: Number(((frecuencia.get(id)?.punta ?? 0) / HORAS_PUNTA).toFixed(1)),
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));

  await mkdir(join(SALIDA, ".."), { recursive: true });
  await writeFile(
    SALIDA,
    JSON.stringify({
      fuente: {
        nombre: "DTPM, GTFS estático del transporte público de Santiago (Metro, Red y trenes)",
        detalle: `Versión ${feed.feed_version}, vigente ${feed.feed_start_date}–${feed.feed_end_date}. Paradas y estaciones de ${COMUNA.nombre} y ~1 km alrededor, con los servicios que se detienen en cada una y sus salidas programadas en un día hábil (martes) y por hora en la punta mañana (07:00-09:00), contando ambos sentidos.`,
        url: PAGINA,
        fecha: `${feed.feed_start_date.slice(0, 4)}-${feed.feed_start_date.slice(4, 6)}-${feed.feed_start_date.slice(6, 8)}`,
      },
      paradas: salida,
    }) + "\n",
  );
  const n = (m: Modo) => salida.filter((s) => s.modo === m).length;
  console.log(`${salida.length} paradas (${n("metro")} estaciones de metro, ${n("bus")} paraderos de bus) → ${SALIDA}`);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await main();
