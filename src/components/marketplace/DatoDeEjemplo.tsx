import s from "./marketplace.module.css";

/** Marca «dato de ejemplo». Con `visible={false}` (avisos reales de portales) no muestra nada. */
export function DatoDeEjemplo({ visible = true }: { visible?: boolean }) {
  if (!visible) return null;
  return <span className={s.ejemplo}>dato de ejemplo</span>;
}
