"use client";

import type { InfoZona } from "@/components/porque/modelo";
import estilos from "./PantallaPrincipal.module.css";

export interface SlotMarketplaceProps {
  zonaIds: string[];
  giro: string;
  infoZonas: Record<string, InfoZona>;
  onCerrar: () => void;
}

export function SlotMarketplace({ zonaIds, giro, infoZonas, onCerrar }: SlotMarketplaceProps) {
  const nombres = zonaIds.map((id) => infoZonas[id]?.nombre ?? id).join(", ");
  return (
    <section className={estilos.marketplace} aria-label="Locales disponibles">
      <header className={estilos.marketplaceCabecera}>
        <h2>Locales disponibles en {nombres}</h2>
        <button type="button" className={estilos.cerrar} onClick={onCerrar} aria-label="Cerrar locales">
          ✕
        </button>
      </header>
      <div className={estilos.marketplacePlaceholder} data-giro={giro} data-zonas={zonaIds.join(",")}>
        Aquí se monta el panel del marketplace con los avisos y su Sello UBI.
      </div>
    </section>
  );
}
