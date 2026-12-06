"use client";

import { PanelAvisos } from "@/components/marketplace";
import type { InfoZona } from "@/components/porque/modelo";
import type { Perfil } from "@/lib/types";
import estilos from "./PantallaPrincipal.module.css";
import { Icono } from "@/components/ui/Icono";

/** Los avisos de ejemplo son pocos: se muestran también los cercanos a la zona, cada uno con su propio Sello. */
export const RADIO_LOCALES_M = 800;

export interface SlotMarketplaceProps {
  zonaIds: string[];
  giro: string;
  perfil: Perfil;
  infoZonas: Record<string, InfoZona>;
  /** Zonas del top: el plan de trámites de un aviso las ofrece si el giro no se permite ahí. */
  alternativas: { id: string; nombre?: string }[];
  onCerrar: () => void;
}

export function SlotMarketplace({ zonaIds, giro, perfil, infoZonas, alternativas, onCerrar }: SlotMarketplaceProps) {
  const nombres = zonaIds.map((id) => infoZonas[id]?.nombre ?? id).join(", ");
  return (
    <section className={estilos.marketplace} aria-label="Locales disponibles">
      <header className={estilos.marketplaceCabecera}>
        <h2>Locales en {nombres} o a {RADIO_LOCALES_M} m o menos</h2>
        <button type="button" className={estilos.cerrar} onClick={onCerrar} aria-label="Cerrar locales">
          <Icono nombre="cerrar" />
        </button>
      </header>
      <PanelAvisos
        zonas={zonaIds}
        giro={giro}
        perfil={perfil}
        radioM={RADIO_LOCALES_M}
        titulo="Avisos con Sello UBI"
        tramites={{ perfil, alternativas }}
      />
    </section>
  );
}
