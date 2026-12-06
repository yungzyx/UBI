/**
 * Ubi, la mascota: qué cara pone según lo que pasa en la app y qué dice.
 * Solo acompaña: nunca da cifras, zonas ni normas (esas las muestra el panel con su fuente).
 */

export type Animo = "reposo" | "saludo" | "pensando" | "celebrando" | "curioso" | "ups" | "durmiendo";

/** Imágenes en /public/mascota (mismo encuadre, 320 × 320). `parpadeo` es el reposo con los ojos cerrados. */
export const IMAGENES_MASCOTA = [
  "reposo",
  "parpadeo",
  "saludo",
  "pensando",
  "celebrando",
  "curioso",
  "ups",
  "durmiendo",
] as const;
export type ImagenMascota = (typeof IMAGENES_MASCOTA)[number];

export interface SenalesApp {
  cargando: boolean;
  error: boolean;
  aviso: "pregunta" | "rechazo" | null;
}

/** Ánimo que se sostiene mientras dure la situación; `null` = libre (reposo, juego o sueño). */
export function animoDeApp({ cargando, error, aviso }: SenalesApp): Animo | null {
  if (cargando) return "pensando";
  if (error || aviso === "rechazo") return "ups";
  if (aviso === "pregunta") return "curioso";
  return null;
}

export const FRASES: Record<Exclude<Animo, "reposo" | "durmiendo">, readonly string[]> = {
  saludo: ["¡Hola! Soy Ubi. Cuéntame qué negocio quieres abrir y te ayudo a ver dónde."],
  pensando: [
    "Revisando el Plan Regulador zona por zona…",
    "Cruzando censo, competencia y transporte…",
    "Buscando dónde tu giro está permitido…",
    "Los números los calcula el código; yo te acompaño.",
  ],
  celebrando: ["¡Listo! Tus mejores zonas ya están en el mapa."],
  curioso: ["Cuéntame un poquito más y sigo buscando."],
  ups: ["Ups… prueba escribiéndolo de otra forma."],
};

/** Lo que dice Ubi cuando lo tocan, en orden. */
export const FRASES_TOQUE: readonly string[] = [
  "¡Je! Me haces cosquillas.",
  "Soy una manzana… de las de la ciudad.",
  "Pregúntame por cualquier negocio: una zapatería, un bar, una veterinaria…",
  "Solo te muestro zonas donde tu giro está permitido.",
  "¿Sabías que una cuadra también se llama manzana?",
];

export const FRASE_MAREO = "¡Me mareo! Mejor sigamos buscando.";
export const FRASE_DESPIERTA = "¡Ah! Me quedé dormido. ¿Seguimos?";

/** Toques seguidos (dentro de la ventana) que marean a Ubi. */
export const TOQUES_MAREO = 5;
export const VENTANA_MAREO_MS = 2500;
/** Sin actividad este tiempo, Ubi se duerme. */
export const SUENO_MS = 45_000;

/** Imagen a mostrar: el reposo parpadea; el resto tiene su propia cara. */
export function imagenDe(animo: Animo, parpadeando: boolean): ImagenMascota {
  if (animo === "reposo") return parpadeando ? "parpadeo" : "reposo";
  return animo;
}
