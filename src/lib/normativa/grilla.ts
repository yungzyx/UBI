import zonasJson from "../../../data/zonas/providencia.json";
import type { Fuente, Zona } from "@/lib/types";

/**
 * Zonas de análisis de Providencia (scripts/datos/grilla-providencia.ts). En modo "prc" cada zona es un
 * polígono edificable del PRC y trae `zonaPRC`, así el filtro normativo no mezcla reglas.
 */
export const zonasAnalisisProvidencia = zonasJson as unknown as {
  fuente: Fuente;
  modo: "prc" | "hexagonos";
  zonas: Zona[];
};

export const zonasProvidencia: Zona[] = zonasAnalisisProvidencia.zonas;
