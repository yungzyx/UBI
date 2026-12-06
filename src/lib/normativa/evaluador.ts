import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import type { Aviso, Evaluador, Evidencia, Perfil, ResultadoNormativa, SelloUBI, Zona } from "@/lib/types";
import { catalogo, giroPorId } from "./giros";
import {
  type EstadoUso,
  type PropiedadesZonaPrc,
  type ResultadoUso,
  evaluarUso,
  permitidoContrato,
  usosProvidencia,
  zonaPrcEnPunto,
  zonasPrcProvidencia,
} from "./prc-providencia";

/**
 * Si al menos esta fracción del área edificable de una zona de análisis cae en zonas PRC donde el giro
 * tiene otro estado que en la zona dominante, el resultado no se afirma: queda "ambiguo".
 */
export const UMBRAL_MEZCLA = 0.25;

/** Zonas PRC que no admiten locales (parques, plazas y espacio público): no cuentan para elegir la dominante. */
const NO_EDIFICABLES = new Set(["Espacio Público", "PqC", "PqI", "PqI(p)", "PqM", "Pqac", "PzC", "PzV", "Pzt", "AVC"]);

const PUNTAJE: Record<EstadoUso, number> = {
  permitido: 100,
  condicionado: 50,
  sin_tabla: 50,
  sin_dato: 50,
  prohibido: 0,
};

type FeaturePrc = Feature<Polygon | MultiPolygon, PropiedadesZonaPrc>;
const featuresPrc = (zonasPrcProvidencia.features as FeaturePrc[]).map((f) => ({ f, bbox: turf.bbox(f) }));

function bboxSeCruzan(a: number[], b: number[]): boolean {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

/** Área (m²) de la zona de análisis que cae en cada zona PRC. */
export function areasPorZonaPrc(geometria: Polygon | MultiPolygon): Map<string, number> {
  const zona = turf.feature(geometria);
  const caja = turf.bbox(zona);
  const areas = new Map<string, number>();
  for (const { f, bbox } of featuresPrc) {
    if (!bboxSeCruzan(caja, bbox)) continue;
    const inter = turf.intersect(turf.featureCollection([zona, f]));
    if (!inter) continue;
    const a = turf.area(inter);
    if (a > 0) areas.set(f.properties.zona, (areas.get(f.properties.zona) ?? 0) + a);
  }
  return areas;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;

/** Resultado normativo de una zona de análisis para el giro del perfil. */
export function evaluarZona(perfil: Perfil, zona: Zona): ResultadoNormativa {
  const giro = perfil.giro;
  const nombreGiro = giroPorId(giro)?.nombre ?? giro;

  // 1. Zona PRC dada explícitamente, o la edificable con más área.
  let dominante: string | undefined = zona.zonaPRC;
  let detalleArea: string | undefined;
  const otros: { zona: string; fraccion: number; uso: ResultadoUso }[] = [];
  if (!dominante) {
    const areas = areasPorZonaPrc(zona.geometria);
    const edificables = [...areas].filter(([z]) => !NO_EDIFICABLES.has(z));
    const total = edificables.reduce((s, [, a]) => s + a, 0);
    if (total > 0) {
      edificables.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      dominante = edificables[0][0];
      detalleArea = `${pct(edificables[0][1] / total)} del área edificable de la zona`;
      for (const [z, a] of edificables.slice(1)) otros.push({ zona: z, fraccion: a / total, uso: evaluarUso(giro, z) });
    } else {
      dominante = zonaPrcEnPunto(zona.centroide)?.zona;
    }
  }

  const uso: ResultadoUso = dominante
    ? evaluarUso(giro, dominante)
    : {
        estado: "sin_tabla",
        giro,
        zona: "",
        razon: "La zona no cae en ninguna zona edificable del PRC de Providencia. Consultar a la DOM.",
        fuente: zonasPrcProvidencia.fuente,
      };

  // 2. Mezcla: si una parte relevante tiene otro estado, no se afirma ni se descarta.
  const distintos = otros.filter((o) => o.uso.estado !== uso.estado);
  const fraccionDistinta = distintos.reduce((s, o) => s + o.fraccion, 0);
  let permitido = permitidoContrato(uso.estado);
  let razon = uso.razon;
  if (permitido !== "ambiguo" && fraccionDistinta >= UMBRAL_MEZCLA) {
    permitido = "ambiguo";
    const resumen = distintos.map((o) => `${o.zona}: ${o.uso.estado}`).join("; ");
    razon = `${uso.razon} Pero ${pct(fraccionDistinta)} de la zona cae en otras zonas del PRC donde «${nombreGiro}» tiene otra regla (${resumen}). Revisar el predio exacto o consultar a la DOM.`;
  }

  const fuentes = [uso.fuente, zonasPrcProvidencia.fuente];
  const evidencia: Evidencia[] = [
    {
      dato: "Zona de uso de suelo del PRC de Providencia",
      valor: dominante ? `${dominante}${detalleArea ? ` (${detalleArea})` : ""}` : "sin zona edificable",
      fuente: zonasPrcProvidencia.fuente,
    },
    { dato: `Uso de «${nombreGiro}» según la Ordenanza Local`, valor: uso.estado, fuente: uso.fuente },
  ];
  if (uso.actividad) evidencia.push({ dato: "Actividad en la ordenanza", valor: uso.actividad, fuente: uso.fuente });
  if (uso.condicion) evidencia.push({ dato: "Condición", valor: uso.condicion, fuente: uso.fuente });
  if (uso.asimilacion === "interpretacion" && uso.nota) {
    evidencia.push({ dato: "Asimilación del giro (interpretación de UBI)", valor: uso.nota, fuente: uso.fuente });
  }
  for (const o of distintos) {
    evidencia.push({
      dato: `Parte de la zona en ${o.zona}`,
      valor: `${pct(o.fraccion)}: ${o.uso.estado}`,
      fuente: o.uso.fuente,
    });
  }

  return {
    zona: zona.id,
    dimension: "normativa",
    puntaje: permitido === "ambiguo" ? 50 : PUNTAJE[uso.estado],
    evidencia,
    fuente: fuentes,
    permitido,
    razon,
    articulo: uso.articulo,
  };
}

/** Evaluador de Normativa (filtro duro del motor) con el PRC de Providencia. */
export const evaluarNormativa = (perfil: Perfil, zonas: Zona[]): ResultadoNormativa[] =>
  zonas.map((z) => evaluarZona(perfil, z));

// Comprobación en compilación: cumple el contrato Evaluador.
const _cumpleContrato: Evaluador = evaluarNormativa;
void _cumpleContrato;

/**
 * Sello UBI de un aviso: los giros del catálogo permitidos (sin condiciones) en la zona PRC del punto.
 * Los condicionados no entran al sello: dependen de algo que el sello no puede verificar (patente, hotel…).
 */
export function calcularSello(aviso: Pick<Aviso, "coordenadas">): SelloUBI {
  const zona = zonaPrcEnPunto(aviso.coordenadas);
  const fila = zona ? usosProvidencia.zonas[zona.zona] : undefined;
  const girosPermitidos = zona
    ? catalogo.giros.filter((g) => evaluarUso(g.id, zona.zona).estado === "permitido").map((g) => g.id)
    : [];
  return {
    girosPermitidos,
    zonaPRC: zona?.zona ?? "",
    fuente: fila
      ? { ...usosProvidencia.fuente, detalle: `Ordenanza Local PRC Providencia, art. ${fila.articulo}, cuadro ${fila.cuadro}; zona según capa MINVU` }
      : zonasPrcProvidencia.fuente,
    advertencia: "La confirmación final corresponde a la DOM",
  };
}
