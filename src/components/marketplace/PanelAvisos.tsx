"use client";

import { useEffect, useState } from "react";
import type { AvisoConSello, Perfil } from "@/lib/types";
import { etiquetaGiro } from "./giros";
import { TarjetaAviso } from "./TarjetaAviso";
import { parametrosPerfil } from "./urls";
import s from "./marketplace.module.css";

export interface PanelAvisosProps {
  zonas: string[];
  giro: string;
  perfil?: Pick<Perfil, "presupuestoArriendoMensualCLP" | "superficieMinM2">;
  titulo?: string;
  /** Incluye los avisos a esta distancia (m) o menos de las zonas, no solo los que caen dentro. */
  radioM?: number;
  /** Con el perfil completo del análisis, cada aviso ofrece su plan de trámites. */
  tramites?: { perfil: Perfil; alternativas: { id: string; nombre?: string }[] };
}

type Estado =
  | { tipo: "cargando" }
  | { tipo: "error"; mensaje: string }
  | { tipo: "listo"; avisos: AvisoConSello[] };

export function PanelAvisos({ zonas, giro, perfil, titulo = "Locales disponibles", radioM, tramites }: PanelAvisosProps) {
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });
  const params = parametrosPerfil(giro, perfil);
  if (zonas.length > 0) params.set("zonas", zonas.join(","));
  if (radioM) params.set("radio", String(radioM));
  const consulta = params.toString();

  useEffect(() => {
    const control = new AbortController();
    setEstado({ tipo: "cargando" });
    fetch(`/api/avisos?${consulta}`, { signal: control.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`Error ${r.status}`);
        setEstado({ tipo: "listo", avisos: (await r.json()) as AvisoConSello[] });
      })
      .catch((e: unknown) => {
        if (!control.signal.aborted) {
          setEstado({ tipo: "error", mensaje: e instanceof Error ? e.message : "Error desconocido" });
        }
      });
    return () => control.abort();
  }, [consulta]);

  // Solo locales donde el Plan Regulador permite el giro: los no elegibles no se muestran.
  const avisos = estado.tipo === "listo" ? (giro ? estado.avisos.filter((a) => a.sello.girosPermitidos.includes(giro)) : estado.avisos) : [];

  return (
    <section className={s.panel} aria-busy={estado.tipo === "cargando"}>
      <header className={s.panelCabecera}>
        <div>
          <h2 className={s.panelTitulo}>{titulo}</h2>
          <p className={s.panelBajada}>
            Ordenados por calce con tu perfil. Cada aviso trae su Sello UBI:{" "}
            {giro ? (
              <>
                si el Plan Regulador permite <strong>{etiquetaGiro(giro).toLowerCase()}</strong> en esa ubicación.
              </>
            ) : (
              "los giros que el Plan Regulador permite en esa ubicación."
            )}
          </p>
        </div>
        {estado.tipo === "listo" && giro && (
          <p className={s.panelConteo}>
            <strong>{avisos.length}</strong> {avisos.length === 1 ? "local" : "locales"} con tu giro permitido
          </p>
        )}
      </header>

      {estado.tipo === "cargando" && (
        <div className={s.grilla}>
          {[0, 1, 2].map((i) => (
            <div key={i} className={s.esqueleto} />
          ))}
        </div>
      )}
      {estado.tipo === "error" && <p className={s.vacio}>No pudimos cargar los avisos ({estado.mensaje}).</p>}
      {estado.tipo === "listo" && avisos.length === 0 && (
        <p className={s.vacio}>No hay locales publicados en estas zonas donde tu giro esté permitido.</p>
      )}
      {estado.tipo === "listo" && avisos.length > 0 && (
        <div className={s.grilla}>
          {avisos.map((aviso) => (
            <TarjetaAviso key={aviso.id} aviso={aviso} giro={giro} perfil={perfil} tramites={tramites} />
          ))}
        </div>
      )}
      <p className={s.nota}>
        Los avisos reales vienen de Toctoc y Chilepropiedades: precios pedidos, confirmar en el aviso original. Donde
        no hay avisos publicados mostramos un local de ejemplo, marcado como «dato de ejemplo».
      </p>
    </section>
  );
}
