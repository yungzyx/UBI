import type { FactorId } from "./types";
import metaNegocios from "../../data/osm/negocios-meta.json";

/** Ficha de un factor: lo que ve cualquier persona (UI, docs/FACTORES.md) y lo que lee el Intérprete. */
export interface FichaFactor {
  /** Nombre corto y descriptivo, ej. «Llegar en Metro». */
  nombre: string;
  /** Qué mide, en una pregunta. */
  pregunta: string;
  /** Qué cosas incluye el factor (lugares, datos). */
  incluye: string[];
  /** Ejemplos de negocios a los que les sirve. */
  sirveA: string[];
  /** De dónde sale el dato y cómo se mide. */
  fuente: string;
  grupo: "publico" | "lugares" | "calle" | "local" | "acceso" | "costo";
}

const OSM = "OpenStreetMap (data/osm/negocios.json)";

/**
 * Catálogo de factores (AGENTS.md §4; diseño 2026-12-06-29-factores). La IA elige cuáles aplican y
 * cuánto pesan; el código mide cada uno. Los 7 primeros son los de siempre; los demás no tienen
 * parámetros (qué incluye y el radio son fijos).
 */
export const CATALOGO_FACTORES: Record<FactorId, FichaFactor> = {
  demanda: {
    nombre: "Tu público vive cerca",
    pregunta: "¿Vive cerca la gente a la que le vendes?",
    incluye: ["Personas censadas del público que elige la IA (familias jóvenes, adultos mayores, estudiantes, residentes…)"],
    sirveA: ["almacenes", "jardines infantiles", "farmacias", "cualquier negocio de barrio"],
    fuente: "Censo 2024 (INE), personas que viven a un radio de la zona",
    grupo: "publico",
  },
  atractores: {
    nombre: "Otros lugares que te traen clientes",
    pregunta: "¿Hay lugares cerca que te traen clientes, que la IA elige para tu negocio?",
    incluye: ["Los tipos de lugar que elige la IA para tu caso (por ejemplo, hospitales para una ortopedia)"],
    sirveA: ["negocios que viven de un lugar específico cercano"],
    fuente: `${OSM}, conteo a un radio`,
    grupo: "lugares",
  },
  competencia: {
    nombre: "Negocios como el tuyo cerca",
    pregunta: "¿Cuántos negocios de tu rubro hay cerca, y te conviene evitarlos o agruparte?",
    incluye: ["Locales de tu mismo rubro (la IA elige cuáles)"],
    sirveA: ["todo negocio con competencia directa", "rubros que se agrupan: bares, mueblerías, automotoras"],
    fuente: `${OSM}, conteo a un radio`,
    grupo: "lugares",
  },
  costo: {
    nombre: "Precio del suelo",
    pregunta: "¿Qué tan caro es instalarse aquí? Más barato, más puntaje",
    incluye: ["Valor fiscal del suelo por m² (SII)"],
    sirveA: ["negocios con presupuesto ajustado", "locales grandes"],
    fuente: "SII, Áreas Homogéneas (valor de suelo, no arriendo)",
    grupo: "costo",
  },
  acceso_metro: {
    nombre: "Llegar en Metro",
    pregunta: "¿Hay una estación de Metro cerca?",
    incluye: ["Accesos y estaciones de Metro"],
    sirveA: ["clínicas", "institutos", "negocios de destino"],
    fuente: "OpenStreetMap y GTFS de transporte público",
    grupo: "acceso",
  },
  acceso_buses: {
    nombre: "Llegar en micro",
    pregunta: "¿Hay paraderos de micro cerca?",
    incluye: ["Paraderos de buses del transporte público"],
    sirveA: ["servicios de barrio", "negocios para público sin auto"],
    fuente: "OpenStreetMap y GTFS de transporte público",
    grupo: "acceso",
  },
  acceso_vehicular: {
    nombre: "Llegar en auto",
    pregunta: "¿Hay una vía principal cerca para llegar en auto?",
    incluye: ["Avenidas y vías principales (troncales, primarias y secundarias)"],
    sirveA: ["talleres", "ferreterías", "negocios que reciben clientes en auto"],
    fuente: "OpenStreetMap, vías principales",
    grupo: "acceso",
  },
  oficinas: {
    nombre: "Oficinas y empresas cerca",
    pregunta: "¿Trabaja mucha gente en oficinas cerca?",
    incluye: ["Empresas", "Oficinas públicas", "Inmobiliarias", "Estudios de abogados", "Coworks", "ONG y fundaciones"],
    sirveA: ["almuerzos", "cafés", "imprentas", "gimnasios"],
    fuente: `${OSM}, oficinas a 400 m`,
    grupo: "lugares",
  },
  colegios: {
    nombre: "Colegios y jardines infantiles",
    pregunta: "¿Hay colegios o jardines infantiles cerca?",
    incluye: ["Colegios", "Jardines infantiles", "Salas cuna"],
    sirveA: ["librerías", "uniformes", "kioscos", "colaciones"],
    fuente: `${OSM}, a 500 m`,
    grupo: "lugares",
  },
  universidades: {
    nombre: "Universidades e institutos",
    pregunta: "¿Hay universidades o institutos cerca?",
    incluye: ["Universidades", "Institutos profesionales", "Centros de formación técnica"],
    sirveA: ["fotocopias", "comida barata", "residencias estudiantiles"],
    fuente: `${OSM}, a 800 m`,
    grupo: "lugares",
  },
  salud: {
    nombre: "Centros de salud",
    pregunta: "¿Hay hospitales, clínicas o consultas cerca?",
    incluye: ["Hospitales", "Clínicas", "Consultas médicas", "Dentistas", "Otros centros de salud"],
    sirveA: ["farmacias", "ópticas", "ortopedias", "cafeterías"],
    fuente: `${OSM}, a 600 m`,
    grupo: "lugares",
  },
  vida_nocturna: {
    nombre: "Vida nocturna",
    pregunta: "¿Hay movimiento de noche cerca?",
    incluye: ["Bares", "Pubs", "Discotecas"],
    sirveA: ["comida rápida nocturna", "botillerías", "bares"],
    fuente: `${OSM}, a 400 m`,
    grupo: "lugares",
  },
  cultura: {
    nombre: "Cultura y espectáculos",
    pregunta: "¿Hay teatros, cines o museos cerca?",
    incluye: ["Teatros", "Cines", "Centros culturales", "Museos", "Galerías de arte"],
    sirveA: ["restaurantes", "cafés", "librerías"],
    fuente: `${OSM}, a 600 m`,
    grupo: "lugares",
  },
  turismo: {
    nombre: "Hoteles y turismo",
    pregunta: "¿Hay turistas cerca?",
    incluye: ["Hoteles", "Hostales", "Casas de huéspedes", "Casas de cambio"],
    sirveA: ["souvenirs", "tours", "restaurantes", "cambio de divisas"],
    fuente: `${OSM}, a 600 m`,
    grupo: "lugares",
  },
  grandes_tiendas: {
    nombre: "Grandes tiendas y supermercados",
    pregunta: "¿Hay un mall, supermercado o feria cerca que atraiga público?",
    incluye: ["Malls", "Supermercados", "Tiendas por departamento", "Ferias y mercados"],
    sirveA: ["comercio complementario", "servicios rápidos", "comida al paso"],
    fuente: `${OSM}, a 800 m`,
    grupo: "lugares",
  },
  tramites_diarios: {
    nombre: "Trámites del día a día",
    pregunta: "¿La gente viene cerca a hacer trámites cotidianos?",
    incluye: ["Bancos", "Correos", "Farmacias"],
    sirveA: ["kioscos", "cafés al paso", "servicios rápidos"],
    fuente: `${OSM}, a 400 m`,
    grupo: "lugares",
  },
  deporte: {
    nombre: "Deporte y gimnasios",
    pregunta: "¿Hay gimnasios o centros deportivos cerca?",
    incluye: ["Centros deportivos", "Gimnasios", "Estadios"],
    sirveA: ["tiendas deportivas", "suplementos", "juguerías"],
    fuente: `${OSM}, a 600 m`,
    grupo: "lugares",
  },
  mascotas: {
    nombre: "Mascotas",
    pregunta: "¿Hay servicios para mascotas cerca?",
    incluye: ["Veterinarias", "Tiendas de mascotas"],
    sirveA: ["peluquerías caninas", "veterinarias", "tiendas de mascotas"],
    fuente: `${OSM}, a 600 m`,
    grupo: "lugares",
  },
  belleza: {
    nombre: "Belleza y cuidado personal",
    pregunta: "¿Hay peluquerías o centros de estética cerca?",
    incluye: ["Peluquerías", "Centros de estética", "Tiendas de cosméticos"],
    sirveA: ["barberías", "spa", "manicure"],
    fuente: `${OSM}, a 400 m`,
    grupo: "lugares",
  },
  servicios_auto: {
    nombre: "Servicios para el auto",
    pregunta: "¿Es una zona de talleres y servicios automotrices?",
    incluye: ["Talleres mecánicos", "Repuestos", "Neumáticos", "Bencineras", "Lavados de autos"],
    sirveA: ["talleres", "repuestos", "lubricentros"],
    fuente: `${OSM}, a 800 m`,
    grupo: "lugares",
  },
  comercio_barrio: {
    nombre: "Comercio de barrio",
    pregunta: "¿Hay comercio cotidiano de barrio cerca?",
    incluye: ["Panaderías", "Verdulerías", "Carnicerías", "Almacenes", "Kioscos"],
    sirveA: ["almacenes", "servicios de barrio", "lavanderías"],
    fuente: `${OSM}, a 300 m`,
    grupo: "lugares",
  },
  gastronomia: {
    nombre: "Polo gastronómico",
    pregunta: "¿Es una zona donde la gente sale a comer?",
    incluye: ["Restaurantes", "Cafés", "Comida rápida", "Heladerías"],
    sirveA: ["pastelerías", "heladerías", "bares", "restaurantes que se agrupan"],
    fuente: `${OSM}, a 400 m`,
    grupo: "lugares",
  },
  comunidad: {
    nombre: "Iglesias y centros comunitarios",
    pregunta: "¿Hay iglesias o centros comunitarios cerca?",
    incluye: ["Templos e iglesias", "Centros comunitarios", "Centros sociales"],
    sirveA: ["florerías", "servicios sociales", "comida para eventos"],
    fuente: `${OSM}, a 600 m`,
    grupo: "lugares",
  },
  talleres_oficios: {
    nombre: "Talleres y oficios",
    pregunta: "¿Hay talleres y oficios cerca?",
    incluye: ["Zapateros", "Sastres y costureras", "Cerrajeros", "Reparación de celulares y computadores", "Vidrierías", "Ferreterías"],
    sirveA: ["maestros", "proveedores", "reparaciones"],
    fuente: `${OSM}, a 800 m`,
    grupo: "lugares",
  },
  servicios_publicos: {
    nombre: "Municipio, tribunales y notarías",
    pregunta: "¿Hay oficinas públicas, tribunales o notarías cerca?",
    incluye: ["Municipalidades", "Tribunales", "Oficinas públicas", "Notarías"],
    sirveA: ["abogados", "gestorías", "fotocopias y timbres", "cafés al paso"],
    fuente: `${OSM}, a 800 m`,
    grupo: "lugares",
  },
  movimiento_calle: {
    nombre: "Movimiento de gente en la calle",
    pregunta: "¿Pasa mucha gente por aquí?",
    incluye: ["Todos los comercios y servicios", "Paraderos de micro", "Accesos de Metro"],
    sirveA: ["ventas por impulso", "comida al paso", "kioscos"],
    fuente: "OpenStreetMap: negocios, paraderos y accesos de Metro a 300 m",
    grupo: "calle",
  },
  variedad_comercio: {
    nombre: "Variedad de comercio",
    pregunta: "¿Es un barrio comercial con muchos tipos de negocio?",
    incluye: ["Cantidad de tipos distintos de negocio cerca"],
    sirveA: ["tiendas que se benefician de un barrio comercial consolidado"],
    fuente: `${OSM}, tipos distintos a 300 m`,
    grupo: "calle",
  },
  frente_avenida: {
    nombre: "Frente a una avenida",
    pregunta: "¿Queda frente a una avenida, a la vista de todos?",
    incluye: ["Avenidas y vías principales a 40 m o menos"],
    sirveA: ["tiendas que viven de ser vistas", "automotoras", "comida rápida"],
    fuente: "OpenStreetMap, vías principales: 100 a ≤ 40 m, 0 a ≥ 200 m",
    grupo: "calle",
  },
  pocos_vecinos: {
    nombre: "Pocos vecinos",
    pregunta: "¿Vive poca gente cerca, para tener menos reclamos por ruido?",
    incluye: ["Personas que viven a 300 m (menos es mejor)"],
    sirveA: ["bares", "talleres", "discotecas", "salas de ensayo"],
    fuente: "Censo 2024 (INE), personas a 300 m",
    grupo: "publico",
  },
  locales_disponibles: {
    nombre: "Locales disponibles",
    pregunta: "¿Hay locales en arriendo cerca?",
    incluye: ["Avisos de arriendo de locales y oficinas publicados"],
    sirveA: ["cualquiera que necesite instalarse pronto"],
    fuente: "Portales de arriendo (data/avisos), avisos a 500 m",
    grupo: "local",
  },
  arriendo_m2: {
    nombre: "Arriendo por m²",
    pregunta: "¿Cuánto cuesta arrendar por m² aquí? Más barato, más puntaje",
    incluye: ["Precio mensual por m² de los avisos cercanos"],
    sirveA: ["negocios con presupuesto ajustado", "locales grandes"],
    fuente: "Portales de arriendo (data/avisos), mediana a 800 m",
    grupo: "costo",
  },
  carga: {
    nombre: "Acceso para carga y camiones",
    pregunta: "¿Pueden llegar camiones fácil?",
    incluye: ["Autopistas y vías troncales"],
    sirveA: ["bodegas", "distribuidoras", "ferreterías", "mueblerías"],
    fuente: "OpenStreetMap, vías troncales y autopistas: 100 a ≤ 300 m, 0 a ≥ 2.000 m",
    grupo: "acceso",
  },
  estacionamientos: {
    nombre: "Estacionamientos",
    pregunta: "¿Hay estacionamientos cerca para tus clientes?",
    incluye: ["Estacionamientos públicos y de superficie"],
    sirveA: ["clínicas", "tiendas grandes", "restaurantes de destino"],
    fuente: "OpenStreetMap (data/osm/extra.json), a 400 m",
    grupo: "acceso",
  },
  parques: {
    nombre: "Parques y plazas",
    pregunta: "¿Hay parques o plazas cerca?",
    incluye: ["Parques", "Plazas", "Juegos infantiles"],
    sirveA: ["cafés", "heladerías", "jugueterías", "arriendo de bicicletas"],
    fuente: "OpenStreetMap (data/osm/extra.json), a 400 m",
    grupo: "lugares",
  },
  bicicleta: {
    nombre: "Llegar en bicicleta",
    pregunta: "¿Hay ciclovías cerca?",
    incluye: ["Ciclovías", "Estacionamientos de bicicletas"],
    sirveA: ["cafés", "tiendas de bicicletas", "comida al paso"],
    fuente: "OpenStreetMap (data/osm/extra.json): 100 con ciclovía a ≤ 100 m, 0 a ≥ 600 m",
    grupo: "acceso",
  },
  nivel_barrio: {
    nombre: "Nivel del barrio",
    pregunta: "¿Es un barrio de mayor poder adquisitivo? Suelo más caro, más puntaje",
    incluye: ["Valor fiscal del suelo por m² (SII), como indicador del nivel del barrio"],
    sirveA: ["tiendas gourmet", "boutiques", "servicios premium"],
    fuente: "SII, Áreas Homogéneas (el mismo dato de «Precio del suelo», al revés)",
    grupo: "costo",
  },
};

/** Los 7 factores de siempre: el respaldo sin IA reparte el peso solo entre ellos. */
export const FACTORES_BASE: readonly FactorId[] = [
  "demanda",
  "atractores",
  "competencia",
  "costo",
  "acceso_metro",
  "acceso_buses",
  "acceso_vehicular",
];

/** Catálogo fijo de factores, en el orden en que se muestran y se ponderan (los 7 de siempre primero). */
export const FACTORES: readonly FactorId[] = Object.keys(CATALOGO_FACTORES) as FactorId[];

export const ETIQUETA_FACTOR = Object.fromEntries(FACTORES.map((f) => [f, CATALOGO_FACTORES[f].nombre])) as Record<FactorId, string>;

export const DESCRIPCION_FACTOR = Object.fromEntries(FACTORES.map((f) => [f, CATALOGO_FACTORES[f].pregunta])) as Record<FactorId, string>;

/** Aviso que ve el usuario cuando el perfil se armó sin IA (`Perfil.factores.origen === "generico"`). */
export const AVISO_SIN_IA = "No se pudo analizar el tipo de negocio sin el asistente de IA";

/** Factores que aplican al perfil (peso > 0), de mayor a menor peso. */
export function factoresElegidos(pesos: Record<FactorId, number>): FactorId[] {
  return FACTORES.filter((f) => (pesos[f] ?? 0) > 0).sort((a, b) => pesos[b] - pesos[a]);
}

/** Radios que la IA puede elegir para demanda, atractores y competencia. */
export const RADIO_MIN_M = 150;
export const RADIO_MAX_M = 2000;

export function acotarRadio(radioM: number): number {
  return Math.round(Math.min(RADIO_MAX_M, Math.max(RADIO_MIN_M, radioM)));
}

/** Etiquetas OSM "clave=valor" que existen en data/osm/negocios.json, con su conteo. */
export const CONTEO_ETIQUETAS_OSM: Readonly<Record<string, number>> = metaNegocios.etiquetas;

export function esEtiquetaOsm(etiqueta: string): boolean {
  return Object.hasOwn(CONTEO_ETIQUETAS_OSM, etiqueta);
}

/** Pesos iguales entre los 7 factores de siempre (`FACTORES_BASE`), en centésimos que suman 1; el resto en 0. */
export function pesosIguales(): Record<FactorId, number> {
  const base = Math.floor(100 / FACTORES_BASE.length);
  const resto = 100 - base * FACTORES_BASE.length;
  const pesos = Object.fromEntries(FACTORES.map((f) => [f, 0])) as Record<FactorId, number>;
  FACTORES_BASE.forEach((f, i) => (pesos[f] = (base + (i < resto ? 1 : 0)) / 100));
  return pesos;
}
