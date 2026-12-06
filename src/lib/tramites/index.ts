import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { CondicionNegocio, EstadoCondicion, Fuente, PasoTramite, Tramite } from "@/lib/types";

/**
 * Trámites para abrir el negocio (AGENTS.md §4, «Trámites y permisos»). Todo aquí es código
 * determinista: los trámites salen solo de `data/tramites.json` (verificada a mano), y el código
 * decide cuáles aplican, por qué y en qué orden. El Gestor de trámites (LLM) solo detecta
 * condiciones y redacta; ver `src/lib/agentes/tramites.ts`.
 */

export const CONDICIONES: readonly CondicionNegocio[] = [
  "vende_alcohol",
  "elabora_alimentos",
  "vende_alimentos_envasados",
  "atiende_publico",
  "obras_o_cambio_destino",
  "publicidad_exterior",
];

/** Cómo se nombra cada condición en el `porque` que ve el usuario. */
export const ETIQUETA_CONDICION: Record<CondicionNegocio, string> = {
  vende_alcohol: "vende bebidas alcohólicas",
  elabora_alimentos: "elabora alimentos",
  vende_alimentos_envasados: "vende alimentos envasados",
  atiende_publico: "atiende público en el local",
  obras_o_cambio_destino: "hace obras o cambia el destino del local",
  publicidad_exterior: "pone letreros o publicidad exterior",
};

export const ADVERTENCIA_TRAMITES =
  "Guía referencial: la confirmación final corresponde a la municipalidad y a cada institución" as const;

const FuenteSchema: z.ZodType<Fuente> = z.object({
  nombre: z.string().min(1),
  detalle: z.string().optional(),
  url: z.string().optional(),
  fecha: z.string().min(1),
});

const ConFuenteSchema = z.object({ texto: z.string().min(1), fuente: FuenteSchema });

export const TramiteSchema: z.ZodType<Tramite> = z.object({
  id: z.string().min(1),
  nombre: z.string().min(1),
  institucion: z.string().min(1),
  paraQue: z.string().min(1),
  requisitos: z.array(z.string()),
  dondeSeHace: z.object({ canal: z.enum(["en_linea", "presencial", "consultar"]), url: z.string().optional() }),
  dependeDe: z.array(z.string()),
  activadoPor: z.object({
    condiciones: z.array(z.enum(CONDICIONES as [CondicionNegocio, ...CondicionNegocio[]])).optional(),
    girosNormativa: z.array(z.string()).optional(),
    siempre: z.literal(true).optional(),
  }),
  plazo: ConFuenteSchema.optional(),
  costo: ConFuenteSchema.optional(),
  fuente: FuenteSchema,
  ambito: z.enum(["nacional", "municipal"]).optional(),
  general: z
    .object({ institucion: z.string().min(1), paraQue: z.string().min(1).optional(), requisitos: z.array(z.string().min(1)) })
    .optional(),
  soloEnComuna: z.literal(true).optional(),
  referencia: z.string().optional(),
});

export const TablaTramitesSchema = z.object({
  version: z.union([z.string(), z.number()]),
  comuna: z.string(),
  datoDeEjemplo: z.boolean(),
  advertencia: z.string().optional(),
  tramites: z.array(TramiteSchema),
});
export type TablaTramites = z.infer<typeof TablaTramitesSchema>;

let cache: TablaTramites | undefined;

/**
 * Lee y valida `data/tramites.json` una vez por proceso. Devuelve `undefined` mientras el archivo no
 * exista (la tabla la escribe a mano la persona 1); si existe pero no valida, lanza.
 */
export function cargarTablaTramites(): TablaTramites | undefined {
  if (!cache && existsSync(join(process.cwd(), "data", "tramites.json"))) {
    cache = TablaTramitesSchema.parse(JSON.parse(readFileSync(join(process.cwd(), "data", "tramites.json"), "utf8")));
  }
  return cache;
}

/**
 * Tabla de trámites para una comuna. La tabla está verificada para `tabla.comuna`; para otra comuna:
 * - los trámites nacionales (SII, SEREMI de Salud RM) quedan iguales;
 * - los municipales usan su versión `general` (institución de esa municipalidad, sin URL, plazo ni costo
 *   de la comuna verificada) y llevan `referencia` para que la UI diga de dónde salen los requisitos;
 * - los `soloEnComuna` y los municipales sin `general` no se ofrecen.
 */
export function tablaParaComuna(tabla: TablaTramites, comuna: string): TablaTramites {
  const norm = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
  if (norm(comuna) === norm(tabla.comuna)) return tabla;
  const tramites = tabla.tramites.flatMap((t): Tramite[] => {
    if (t.ambito === "nacional") return [t];
    if (t.soloEnComuna || !t.general) return [];
    const { plazo: _plazo, costo: _costo, general, ...resto } = t;
    return [
      {
        ...resto,
        institucion: `Municipalidad de ${comuna}, ${general.institucion}`,
        paraQue: general.paraQue ?? t.paraQue,
        requisitos: general.requisitos,
        dondeSeHace: { canal: "consultar" },
        referencia: tabla.comuna,
      },
    ];
  });
  const ids = new Set(tramites.map((t) => t.id));
  return {
    ...tabla,
    comuna,
    tramites: tramites.map((t) => ({ ...t, dependeDe: t.dependeDe.filter((d) => ids.has(d)) })),
  };
}

export type Condiciones = Partial<Record<CondicionNegocio, EstadoCondicion>>;

export interface OpcionesSeleccion {
  giroNormativa?: string;
  nombreGiro?: string;                          // cómo se muestra el giro en el `porque`
  condiciones: Condiciones;
  /** Dictamen normativo de la zona: si es "ambiguo", los trámites de la DOM van primero. */
  zonaNormativa?: true | false | "ambiguo";
}

/** ¿El trámite es de la Dirección de Obras Municipales? */
export function esDeLaDOM(t: Tramite): boolean {
  return /\bDOM\b|obras municipales/i.test(t.institucion);
}

function aplicacion(t: Tramite, o: OpcionesSeleccion): Pick<PasoTramite, "aplica" | "porque"> | undefined {
  const { siempre, girosNormativa = [], condiciones = [] } = t.activadoPor;
  if (siempre) return { aplica: "si", porque: "Aplica a todo negocio que abre un local." };
  if (o.giroNormativa && girosNormativa.includes(o.giroNormativa)) {
    return { aplica: "si", porque: `Aplica por el giro: ${o.nombreGiro ?? o.giroNormativa}.` };
  }
  const si = condiciones.filter((c) => o.condiciones[c] === "si");
  if (si.length > 0) return { aplica: "si", porque: `Aplica porque tu negocio ${si.map((c) => ETIQUETA_CONDICION[c]).join(" y ")}.` };
  const dudosas = condiciones.filter((c) => o.condiciones[c] === "a_confirmar");
  if (dudosas.length > 0) {
    return {
      aplica: "puede_aplicar",
      porque: `Puede aplicar si tu negocio ${dudosas.map((c) => ETIQUETA_CONDICION[c]).join(" o ")}: confírmalo.`,
    };
  }
  return undefined;
}

/**
 * Elige los trámites que aplican y los ordena por `dependeDe` (orden topológico estable: entre los
 * que están listos, gana el que va antes en la tabla; si la zona es "ambiguo", antes los de la DOM).
 * Las dependencias que no aplican se ignoran; un ciclo no se rompe en silencio: esos pasos van al
 * final, en el orden de la tabla.
 */
export function seleccionarPasos(tramites: Tramite[], opciones: OpcionesSeleccion): PasoTramite[] {
  const elegidos: PasoTramite[] = [];
  for (const t of tramites) {
    const a = aplicacion(t, opciones);
    if (a) elegidos.push({ ...t, ...a });
  }
  const ids = new Set(elegidos.map((p) => p.id));
  const prioridad = (p: PasoTramite) => (opciones.zonaNormativa === "ambiguo" && esDeLaDOM(p) ? 0 : 1);
  const pendientes = elegidos.map((p, indice) => ({ p, indice, deps: new Set(p.dependeDe.filter((d) => ids.has(d) && d !== p.id)) }));
  const orden: PasoTramite[] = [];
  const hechos = new Set<string>();
  while (pendientes.length > 0) {
    const listos = pendientes.filter((x) => [...x.deps].every((d) => hechos.has(d)));
    if (listos.length === 0) break;
    listos.sort((a, b) => prioridad(a.p) - prioridad(b.p) || a.indice - b.indice);
    const siguiente = listos[0];
    orden.push(siguiente.p);
    hechos.add(siguiente.p.id);
    pendientes.splice(pendientes.indexOf(siguiente), 1);
  }
  return orden.concat(pendientes.map((x) => x.p));
}
