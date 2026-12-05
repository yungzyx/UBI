import type { AvisoConSello } from "@/lib/types";
import { DatoDeEjemplo } from "../DatoDeEjemplo";
import { FotoAviso } from "../FotoAviso";
import { formatoCLP, formatoM2 } from "../formato";
import { SelloUBI } from "../SelloUBI";
import s from "./reserva.module.css";

export function ResumenAviso({ aviso, giro }: { aviso: AvisoConSello; giro?: string }) {
  return (
    <section className={s.resumen}>
      <FotoAviso src={aviso.fotos[0]} alt={`Foto del local en ${aviso.direccion}`} />
      <div className={s.resumenCuerpo}>
        <p className={s.sobretitulo}>Local seleccionado</p>
        <h2 className={s.direccion}>{aviso.direccion}</h2>
        <dl className={s.datos}>
          <div>
            <dt>
              Superficie <DatoDeEjemplo />
            </dt>
            <dd>{formatoM2(aviso.superficieM2)}</dd>
          </div>
          <div>
            <dt>
              Uso actual <DatoDeEjemplo />
            </dt>
            <dd>{aviso.usoActual}</dd>
          </div>
          <div>
            <dt>
              Arriendo mensual <DatoDeEjemplo />
            </dt>
            <dd>{formatoCLP(aviso.precioArriendoMensualCLP)}</dd>
          </div>
          <div>
            <dt>Calce con tu perfil</dt>
            <dd>{aviso.calce}/100</dd>
          </div>
        </dl>
        <SelloUBI sello={aviso.sello} giro={giro} />
      </div>
    </section>
  );
}
