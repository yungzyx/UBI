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
  | "acceso_vehicular"
  // Diseño 2026-12-06 (29 factores nuevos): lugares cercanos (conteo OSM con etiquetas fijas)…
  | "oficinas"
  | "colegios"
  | "universidades"
  | "salud"
  | "vida_nocturna"
  | "cultura"
  | "turismo"
  | "grandes_tiendas"
  | "tramites_diarios"
  | "deporte"
  | "mascotas"
  | "belleza"
  | "servicios_auto"
  | "comercio_barrio"
  | "gastronomia"
  | "comunidad"
  | "talleres_oficios"
  | "servicios_publicos"
  // …la calle, el local y el barrio
  | "movimiento_calle"
  | "variedad_comercio"
  | "frente_avenida"
  | "pocos_vecinos"
  | "locales_disponibles"
  | "arriendo_m2"
  | "carga"
  | "estacionamientos"
  | "parques"
  | "bicicleta"
  | "nivel_barrio";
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
  comparacion?: ComparacionPreferencia;         // solo si el usuario prefiere una comuna y la mejor zona global queda fuera
}

/**
 * Preferencia del usuario frente a la mejor zona del motor. La preferencia manda en el top; esto es el
 * contraste. Las cifras salen del código (percentiles), la frase es una plantilla.
 */
export interface ComparacionPreferencia {
  preferencia: { comunas: string[]; mejor?: ZonaRankeada };   // sin `mejor` si la preferencia no tiene zonas permitidas
  motor: { comuna: string; mejor: ZonaRankeada };
  diferencia: { puntajeFinal: number; porFactor: Partial<Record<FactorId, number>> }; // motor − preferencia
  frase: string;
}

export interface Aviso {
  id: string;
  direccion: string;
  rolSII?: string;
  coordenadas: [number, number];
  superficieM2: number;
  precioArriendoMensualCLP: number;             // precio pedido en el aviso (o de ejemplo)
  usoActual: string;
  fotos: string[];
  contacto: string;
  /** true: local de ejemplo (precio, fotos y contacto inventados); false: aviso publicado en un portal. */
  datoDeEjemplo: boolean;
  /** Solo avisos reales: portal, enlace al aviso original y fecha de extracción. */
  origen?: { portal: string; url: string; fecha: string };
  descripcion?: string;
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

/** Condiciones del negocio que activan trámites (lista cerrada; AGENTS.md §4, Trámites). */
export type CondicionNegocio =
  | "vende_alcohol"
  | "elabora_alimentos"
  | "vende_alimentos_envasados"
  | "atiende_publico"
  | "obras_o_cambio_destino"
  | "publicidad_exterior";

export type EstadoCondicion = "si" | "no" | "a_confirmar";

export interface Tramite {                      // fila de data/tramites.json, verificada a mano
  id: string;                                   // ej. "patente_comercial"
  nombre: string;
  institucion: string;                          // "Municipalidad de Providencia", "SII", "SEREMI de Salud RM", "DOM"
  paraQue: string;
  requisitos: string[];
  dondeSeHace: { canal: "en_linea" | "presencial" | "consultar"; url?: string }; // consultar: canal no verificado en esa comuna
  dependeDe: string[];                          // ids de trámites que van antes
  activadoPor: { condiciones?: CondicionNegocio[]; girosNormativa?: string[]; siempre?: true };
  plazo?: { texto: string; fuente: Fuente };    // solo con fuente
  costo?: { texto: string; fuente: Fuente };    // solo con fuente
  fuente: Fuente;
  /** nacional: igual en todas las comunas (SII, SEREMI RM); municipal: lo da cada municipalidad. */
  ambito?: "nacional" | "municipal";
  /** Municipal: versión para las comunas sin guía verificada (sin datos propios de la comuna de la tabla). */
  general?: { institucion: string; paraQue?: string; requisitos: string[] };
  /** Trámite propio de la comuna de la tabla: no se ofrece en otras. */
  soloEnComuna?: true;
  /** Si el paso viene de la versión general: la comuna cuya guía verificada sirvió de referencia. */
  referencia?: string;
}

export interface PasoTramite extends Tramite {
  aplica: "si" | "puede_aplicar";               // puede_aplicar = su condición quedó "a_confirmar"
  porque: string;                               // lo escribe el código: qué condición o giro lo activa
  explicacion?: string;                         // la redacta el Gestor, solo con los datos del trámite
}

export interface PlanTramites {
  zona: string;
  giroNormativa?: string;
  normativa: { permitido: true | false | "ambiguo"; razon: string; articulo?: string; fuente: Fuente[] };   // dictamen del código para la zona
  condiciones: { id: CondicionNegocio; estado: EstadoCondicion; justificacion: string }[];
  pasos: PasoTramite[];                         // ordenados por dependencias (si la zona es "ambiguo", primero los de la DOM)
  soluciones: { problema: string; propuesta: string; citas: Fuente[] }[];   // zona prohibida/ambigua, local con otro uso, alcohol
  consultaDOM?: { texto: string; citas: Fuente[] };                        // borrador, si la zona es "ambiguo" o hay cambio de destino
  advertencia: "Guía referencial: la confirmación final corresponde a la municipalidad y a cada institución";
  origen: "llm" | "plantilla";
}
