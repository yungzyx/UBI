import type { Polygon, MultiPolygon } from "geojson";

export interface Fuente {
  nombre: string;        // "PRC Providencia, Ordenanza Local", "Censo 2024 INE", "OpenStreetMap"
  detalle?: string;      // artículo, tabla, capa o consulta
  url?: string;
  fecha: string;         // vigencia o fecha de descarga, ISO
}

/** Catálogo fijo de factores (AGENTS.md §4): la IA elige cuáles aplican al negocio y cuánto pesan. */
export type FactorId =
  | "demanda"
  | "atractores"
  | "competencia"
  | "costo"
  | "acceso_metro"
  | "acceso_buses"
  | "acceso_vehicular";
export type Dimension = FactorId | "normativa";
/** Nombre anterior de `FactorId`. */
export type DimensionPonderada = FactorId;

export interface ParametrosFactores {           // los elige la IA; el código los valida (etiquetas del catálogo, radios 150-2000 m)
  demanda?: { publicos: string[]; radioM: number };
  atractores?: { etiquetas: string[]; radioM: number };   // etiquetas OSM "clave=valor" de data/osm/negocios-meta.json
  competencia?: { etiquetas: string[]; radioM: number; sentido: "evitar" | "agrupar" };
}

export interface FactoresPerfil {
  parametros: ParametrosFactores;
  justificacion: Partial<Record<FactorId, string>>;      // una frase por factor elegido, la ve el usuario
  giroNormativa?: string;                       // fila de data/prc-usos.json; sin ella la normativa es "ambiguo" → DOM
  origen: "llm" | "generico";                   // "generico": sin IA, pesos iguales y aviso honesto
}

export interface Perfil {                       // salida del Intérprete, validada con Zod
  giro: string;                                 // código corto del negocio, ej. "tienda_zapatos"; no es un catálogo
  descripcionGiro: string;
  publicoObjetivo: string[];                    // ej. ["familias_jovenes"]
  presupuestoArriendoMensualCLP?: number;
  superficieMinM2?: number;
  pesos: Record<FactorId, number>;              // 0 = el factor no aplica; los elegidos suman 1
  factores: FactoresPerfil;
  textoOriginal: string;
}

export interface Zona {                         // unidad de análisis: manzana del Censo partida por zona PRC
  id: string;
  nombre?: string;
  geometria: Polygon | MultiPolygon;
  centroide: [number, number];                  // [lng, lat]
  zonaPRC?: string;                             // sigla de la ordenanza, ej. "UpR y Er"; sin ella → "ambiguo"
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
  sinDato?: true;                               // el evaluador no tiene datos para esta zona: el motor le da percentil 50 (neutro)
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
  puntajeFinal: number;                         // suma ponderada 0-100 de `puntajes`
  puntajes: Record<FactorId, number>;           // percentil 0-100 de cada factor entre las zonas analizadas; 0 si no aplica
  normativa: ResultadoNormativa;
  resultados: ResultadoEvaluador[];            // puntaje crudo y evidencia de cada evaluador
}

export interface ZonaDescartada {
  zona: string;
  normativa: ResultadoNormativa;
  puntajeSinFiltro: number;                     // cuánto habría sacado: alimenta el momento «whoa»
  posicionSinFiltro: number;                    // puesto que habría tenido entre las zonas permitidas si la norma la permitiera (1 = habría sido la #1)
  puntajes: Record<FactorId, number>;           // vector de factores, igual que en ZonaRankeada
}

export interface Explicacion {
  porZona: { zona: string; texto: string; citas: Fuente[] }[];
  descartadaDestacada?: { zona: string; texto: string; citas: Fuente[] };
}

export type Postura = "a_favor" | "en_contra" | "neutral";

export interface IntervencionAgente {
  departamento: Dimension;                      // un factor elegido (peso > 0) o "normativa"
  zona: string;                                 // Zona.id de una zona del top (que está entre los finalistas)
  postura: Postura;                             // la decide el código con el percentil de `puntajes`, no el LLM
  texto: string;                                // solo con la evidencia de ese departamento
  citas: Fuente[];
}

export interface Deliberacion {
  intervenciones: IntervencionAgente[];         // por zona del top, en orden; dentro, departamentos de mayor a menor peso y al final normativa
  resumen: { zonaGanadora: string; texto: string; citas: Fuente[] };   // moderador: por qué gana la #1
  origen: "llm" | "plantilla" | "mixto";
}

export interface ResultadoAnalisis {
  perfil: Perfil;
  zonas: Zona[];                                // geometrías de todas las zonas evaluadas (para el mapa)
  top: ZonaRankeada[];                          // las 3 mejores
  todas: ZonaRankeada[];                        // para colorear el mapa
  descartadas: ZonaDescartada[];
  finalistas: string[];                         // ids de las primeras 8 permitidas (top incluido): base de la deliberación
  explicacion: Explicacion;
  deliberacion?: Deliberacion;                  // opcional: no existe si el top está vacío; la UI debe funcionar sin ella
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
