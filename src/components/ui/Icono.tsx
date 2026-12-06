import type { CSSProperties } from "react";

/** Íconos de trazo fino (1,5 px, color del texto). Decorativos: el texto vecino o el aria-label del botón dice qué son. */
const TRAZOS = {
  cerrar: "M6 6l12 12M18 6L6 18",
  prohibido: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  alerta: "M12 4l9 16H3L12 4zM12 10v4.5M12 17.5v.01",
  estrella: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5z",
  aFavor: "M12 19V5M6 11l6-6 6 6",
  enContra: "M12 5v14M6 13l6 6 6-6",
  neutral: "M5 12h14",
  afuera: "M8 16L16 8M9.5 8H16v6.5",
  flecha: "M5 12h14M13 6l6 6-6 6",
  repetir: "M19 12a7 7 0 11-2.05-4.95M19 4.5V8h-3.5",
  info: "M12 11v5.5M12 7.5v.01M12 21a9 9 0 100-18 9 9 0 000 18z",
} as const;

export type NombreIcono = keyof typeof TRAZOS;

export function Icono({ nombre, className, style }: { nombre: NombreIcono; className?: string; style?: CSSProperties }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      style={{ flex: "0 0 auto", verticalAlign: "-0.14em", ...style }}
    >
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}
