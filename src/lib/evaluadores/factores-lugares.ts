import type { Evaluador, Fuente, ResultadoEvaluador } from "../types";
import { CATALOGO_FACTORES } from "../factores";
import { crearEvaluadorConteo, PUNTAJE_NEUTRO_COMPETENCIA } from "./competencia";
import { datosNegocios, type DatosNegocios } from "./osm-datos";

/** Factores que cuentan lugares OSM cercanos con una lista fija de etiquetas (diseño 2026-12-06-29-factores). */
export type FactorLugar =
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
  | "servicios_publicos";

/**
 * Qué etiquetas OSM cuenta cada factor y a qué radio. `clave=*` es un comodín (todas las de esa clave);
 * `excluir` saca etiquetas que ya cuenta otro factor, para no contar dos veces lo mismo.
 */
export const ETIQUETAS_LUGARES: Record<FactorLugar, { etiquetas: string[]; radioM: number; excluir?: string[] }> = {
  oficinas: { etiquetas: ["office=*"], radioM: 400, excluir: ["office=educational_institution", "office=government", "office=notary"] },
  colegios: { etiquetas: ["amenity=school", "amenity=kindergarten", "amenity=childcare"], radioM: 500 },
  universidades: { etiquetas: ["amenity=university", "amenity=college", "office=educational_institution"], radioM: 800 },
  salud: { etiquetas: ["amenity=hospital", "amenity=clinic", "amenity=doctors", "amenity=dentist", "healthcare=*"], radioM: 600 },
  vida_nocturna: { etiquetas: ["amenity=bar", "amenity=pub", "amenity=nightclub"], radioM: 400 },
  cultura: { etiquetas: ["amenity=theatre", "amenity=cinema", "amenity=arts_centre", "tourism=museum", "tourism=gallery"], radioM: 600 },
  turismo: { etiquetas: ["tourism=hotel", "tourism=hostel", "tourism=guest_house", "amenity=bureau_de_change"], radioM: 600 },
  grandes_tiendas: { etiquetas: ["shop=mall", "shop=supermarket", "shop=department_store", "amenity=marketplace"], radioM: 800 },
  tramites_diarios: { etiquetas: ["amenity=bank", "amenity=post_office", "amenity=pharmacy"], radioM: 400 },
  deporte: { etiquetas: ["leisure=sports_centre", "leisure=fitness_centre", "leisure=stadium"], radioM: 600 },
  mascotas: { etiquetas: ["amenity=veterinary", "shop=pet"], radioM: 600 },
  belleza: { etiquetas: ["shop=hairdresser", "shop=beauty", "shop=cosmetics"], radioM: 400 },
  servicios_auto: { etiquetas: ["shop=car_repair", "shop=car_parts", "shop=tyres", "amenity=fuel", "amenity=car_wash"], radioM: 800 },
  comercio_barrio: { etiquetas: ["shop=bakery", "shop=greengrocer", "shop=butcher", "shop=convenience", "shop=kiosk"], radioM: 300 },
  gastronomia: { etiquetas: ["amenity=restaurant", "amenity=cafe", "amenity=fast_food", "amenity=ice_cream"], radioM: 400 },
  comunidad: { etiquetas: ["amenity=place_of_worship", "amenity=community_centre", "amenity=social_facility"], radioM: 600 },
  talleres_oficios: { etiquetas: ["craft=*", "shop=hardware", "shop=doityourself"], radioM: 800 },
  servicios_publicos: { etiquetas: ["amenity=townhall", "amenity=courthouse", "office=government", "office=notary"], radioM: 800 },
};

/**
 * Lleva la lista del factor a etiquetas que existen en los datos: `clave=*` se expande a todas las
 * etiquetas de esa clave (en el orden de `disponibles`) y las que no existen se descartan.
 */
export function expandirEtiquetas(etiquetas: string[], disponibles: Readonly<Record<string, number>>): string[] {
  const claves = Object.keys(disponibles);
  const salida = etiquetas.flatMap((e) =>
    e.endsWith("=*") ? claves.filter((k) => k.startsWith(e.slice(0, -1))) : Object.hasOwn(disponibles, e) ? [e] : [],
  );
  return [...new Set(salida)];
}

/**
 * Un evaluador por factor de lugares: cuenta los negocios OSM con las etiquetas fijas del factor a su
 * radio (percentil directo: más lugares, más puntaje). Si los datos no traen ningún lugar de ese tipo,
 * todas las zonas quedan sin dato (el motor les da el percentil neutro).
 */
export function crearEvaluadoresLugares(datos: DatosNegocios): Record<FactorLugar, Evaluador> {
  const disponibles: Record<string, number> = {};
  for (const f of datos.negocios.features) disponibles[f.properties.etiqueta] = (disponibles[f.properties.etiqueta] ?? 0) + 1;

  const crear = (factor: FactorLugar): Evaluador => {
    const { radioM, excluir = [] } = ETIQUETAS_LUGARES[factor];
    const etiquetas = expandirEtiquetas(ETIQUETAS_LUGARES[factor].etiquetas, disponibles).filter((e) => !excluir.includes(e));
    const nombre = CATALOGO_FACTORES[factor].nombre;
    if (etiquetas.length === 0) {
      const fuente: Fuente = { ...datos.fuente, detalle: `Sin lugares de «${nombre}» en los datos; puntaje neutro` };
      return (_perfil, zonas): ResultadoEvaluador[] =>
        zonas.map((zona) => ({
          zona: zona.id,
          dimension: factor,
          puntaje: PUNTAJE_NEUTRO_COMPETENCIA,
          evidencia: [{ dato: `${nombre} a ${radioM} m`, valor: "sin dato", fuente }],
          fuente: [datos.fuente],
          sinDato: true,
        }));
    }
    return crearEvaluadorConteo(datos, { dimension: factor, nombre, leer: () => ({ etiquetas, radioM, sentido: "atraer" }) });
  };

  return Object.fromEntries((Object.keys(ETIQUETAS_LUGARES) as FactorLugar[]).map((f) => [f, crear(f)])) as Record<FactorLugar, Evaluador>;
}

/** Evaluadores de lugares con data/osm/negocios.json (todas las comunas cargadas). */
export const evaluadoresLugares = crearEvaluadoresLugares(datosNegocios);
