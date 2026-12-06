import type { Fuente } from "@/lib/types";
import type { ComunaUBI } from "@/lib/comunas";
import type { AvisoFuente } from "./avisosGeojson";
import avisosProvidencia from "../../../data/avisos/providencia.json";
import avisosNunoa from "../../../data/avisos/nunoa.json";
import avisosLasCondes from "../../../data/avisos/las-condes.json";
import avisosLaFlorida from "../../../data/avisos/la-florida.json";

// Avisos publicados en portales (Toctoc y Chilepropiedades, extraídos con Firecrawl por
// scripts/datos/avisos-providencia.ts). Precios pedidos, no de cierre: pueden estar desactualizados.

interface AvisoPortal {
  id: string;
  portal: string;
  tipo: string;
  url: string;
  titulo?: string | null;
  direccion?: string | null;
  comuna: string;
  coordenadas: [number, number] | null;
  superficieM2: number | null;
  precioArriendoMensualCLP: number | null;
  descripcion?: string | null;
  fotos?: string[] | null;
  contacto?: { publicador?: string | null; telefono?: string | null; email?: string | null } | null;
}

interface ArchivoAvisos {
  fuente: Fuente;
  avisos: AvisoPortal[];
}

export const ARCHIVOS_AVISOS: Partial<Record<ComunaUBI, ArchivoAvisos>> = {
  providencia: avisosProvidencia as unknown as ArchivoAvisos,
  nunoa: avisosNunoa as unknown as ArchivoAvisos,
  "las-condes": avisosLasCondes as unknown as ArchivoAvisos,
  "la-florida": avisosLaFlorida as unknown as ArchivoAvisos,
};

const NOMBRE_PORTAL: Record<string, string> = { toctoc: "Toctoc", chilepropiedades: "Chilepropiedades" };

export function nombrePortal(portal: string): string {
  return NOMBRE_PORTAL[portal] ?? portal;
}

function contactoDe(a: AvisoPortal): string {
  const c = a.contacto;
  const partes = [c?.publicador, c?.telefono, c?.email].filter((p): p is string => Boolean(p?.trim()));
  return partes.length > 0 ? partes.join(" · ") : `Ver en ${nombrePortal(a.portal)}`;
}

/** Pasa un aviso del portal al contrato `Aviso`. Sin ubicación, superficie o precio no se puede mostrar. */
export function avisoDePortal(a: AvisoPortal, fecha: string): AvisoFuente | null {
  if (!a.coordenadas || !(a.superficieM2 && a.superficieM2 > 0) || !(a.precioArriendoMensualCLP && a.precioArriendoMensualCLP > 0)) {
    return null;
  }
  return {
    id: a.id,
    direccion: `${a.direccion?.trim() || a.titulo?.trim() || "Dirección no publicada"}, ${a.comuna}`,
    coordenadas: a.coordenadas,
    superficieM2: a.superficieM2,
    precioArriendoMensualCLP: a.precioArriendoMensualCLP,
    usoActual: a.tipo === "local" ? "Local comercial" : "Oficina",
    fotos: a.fotos ?? [],
    contacto: contactoDe(a),
    datoDeEjemplo: false,
    origen: { portal: nombrePortal(a.portal), url: a.url, fecha },
    ...(a.descripcion?.trim() ? { descripcion: a.descripcion.trim() } : {}),
  };
}

let cache: AvisoFuente[] | undefined;
/** Avisos reales de todas las comunas cargadas que se pueden ubicar en el mapa. */
export function avisosReales(): AvisoFuente[] {
  cache ??= Object.values(ARCHIVOS_AVISOS).flatMap(({ fuente, avisos }) =>
    avisos.map((a) => avisoDePortal(a, fuente.fecha)).filter((a): a is AvisoFuente => a !== null),
  );
  return cache;
}
