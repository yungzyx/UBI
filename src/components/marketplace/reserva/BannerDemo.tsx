import s from "./reserva.module.css";

export function BannerDemo() {
  return (
    <div className={s.banner} role="note">
      <strong>Modo demostración</strong>
      <span>El pago es simulado: no se cobra ni se envía nada al propietario.</span>
    </div>
  );
}
