import type { Polygon, MultiPolygon } from "geojson";

export interface Fuente {
  nombre: string;        // "PRC Ñuñoa, Ordenanza Local", "Censo 2024 INE", "OpenStreetMap"
  detalle?: string;      // artículo, tabla, capa o consulta
  url?: string;
  fecha: string;         // vigencia o fecha de descarga, ISO
}

export type Dimension = "normativa" | "demanda" | "competencia" | "costo" | "accesibilidad";
export type DimensionPonderada = Exclude<Dimension, "normativa">;

export interface Perfil {                       // salida del Intérprete, validada con Zod
  giro: string;                                 // código interno del giro del demo, ej. "cafeteria"
  descripcionGiro: string;
  publicoObjetivo: string[];                    // ej. ["familias_jovenes"]
  presupuestoArriendoMensualCLP?: number;
  superficieMinM2?: number;
  pesos: Record<DimensionPonderada, number>;    // suman 1
  ubicacion?: {                                 // opcional: acota las zonas evaluadas al radio
    referencia: string;                         // texto extraído por el Intérprete, ej. "Metro Manuel Montt"
    lat: number;                                // resuelto por código (gazetteer OSM), no por el LLM
    lng: number;
    radioM: number;                             // por defecto 800
  };
  textoOriginal: string;
}

export interface Zona {                         // unidad de análisis (manzana INE o hexágono)
  id: string;
  nombre?: string;
  geometria: Polygon | MultiPolygon;
  centroide: [number, number];                  // [lng, lat]
  zonaPRC?: string;                             // código de zona del PRC, ej. "Z-3"
}

export interface Evidencia {
  dato: string;                                 // "Hogares con niños menores de 6 años"
  valor: number | string;
  unidad?: string;
  fuente: Fuente;
}

export interface ResultadoEvaluador {           // { zona, puntaje, evidencia, fuente }
  zona: string;                                 // Zona.id
  dimension: Dimension;
  puntaje: number;                              // 0-100
  evidencia: Evidencia[];
  fuente: Fuente[];
}

export interface ResultadoNormativa extends ResultadoEvaluador {
  dimension: "normativa";
  permitido: true | false | "ambiguo";          // false → la zona se descarta; "ambiguo" → derivar a la DOM
  razon: string;
  articulo?: string;
}

export type Evaluador = (perfil: Perfil, zonas: Zona[]) => ResultadoEvaluador[];

export interface ZonaRankeada {
  zona: string;
  puntajeFinal: number;                         // suma ponderada 0-100
  puntajes: Record<DimensionPonderada, number>;
  normativa: ResultadoNormativa;
  resultados: ResultadoEvaluador[];
}

export interface ZonaDescartada {
  zona: string;
  normativa: ResultadoNormativa;
  puntajeSinFiltro: number;                     // cuánto habría sacado: alimenta el momento «whoa»
}

export interface Explicacion {
  porZona: { zona: string; texto: string; citas: Fuente[] }[];
  descartadaDestacada?: { zona: string; texto: string; citas: Fuente[] };
}

export interface ResultadoAnalisis {
  perfil: Perfil;
  zonas: Zona[];                                // geometrías de todas las zonas evaluadas (para el mapa)
  top: ZonaRankeada[];                          // las 3 mejores
  todas: ZonaRankeada[];                        // para colorear el mapa
  descartadas: ZonaDescartada[];
  explicacion: Explicacion;
}

export interface Aviso {
  id: string;
  direccion: string;                            // predio real
  rolSII?: string;
  coordenadas: [number, number];
  superficieM2: number;
  precioArriendoMensualCLP: number;             // dato de ejemplo
  usoActual: string;
  fotos: string[];                              // dato de ejemplo
  contacto: string;                             // dato de ejemplo
  datoDeEjemplo: true;
}

export interface SelloUBI {
  girosPermitidos: string[];
  zonaPRC: string;
  fuente: Fuente;
  advertencia: "La confirmación final corresponde a la DOM";
}

export interface AvisoConSello extends Aviso {
  zona: string;
  sello: SelloUBI;
  calce: number;                                // 0-100, calce con el perfil
}
