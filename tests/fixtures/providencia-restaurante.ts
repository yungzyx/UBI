import { FACTORES } from "@/lib/factores";
import type { FactorId, Fuente, Perfil, Zona } from "@/lib/types";
import { factoresDePrueba, pesosCon } from "../helpers/perfil";
import {
  crearEvaluadorMock,
  crearEvaluadorNormativaMock,
  type RegistroEvaluadores,
  type ReglaNormativaMock,
} from "@/lib/motor";

/**
 * FIXTURE DE TEST: caso «whoa» del demo (Providencia, giro restaurante).
 * Geometrías, puntajes y zonas FIX-* son datos de ejemplo para probar el motor; no son
 * datos de la comuna y no deben usarse en data/ ni en el demo. Lo único tomado de la
 * norma es la regla de UpR/Er (Art. 6.2.14, cuadro 34) y que ZUSP se deriva a la DOM.
 */

export const ZONA_BARROS_BORGONO = "fixture-prov-barros-borgono";
export const ZONA_ZUSP = "fixture-prov-zusp";

export const ARTICULO_UPR_ER = "Art. 6.2.14, cuadro 34";

export const FUENTE_PRC_PROVIDENCIA: Fuente = {
  nombre: "PRC Providencia, Ordenanza Local refundida (fixture de test)",
  detalle: ARTICULO_UPR_ER,
  fecha: "2025-05",
};

export const PERFIL_RESTAURANTE: Perfil = {
  giro: "restaurante",
  descripcionGiro: "Restaurante de comida casera (fixture de test)",
  publicoObjetivo: ["oficinistas", "residentes"],
  presupuestoArriendoMensualCLP: 2_500_000,
  pesos: pesosCon({ demanda: 0.35, competencia: 0.25, costo: 0.2, acceso_metro: 0.2 }),
  factores: factoresDePrueba("restaurante"),
  textoOriginal: "Quiero abrir un restaurante en Providencia cerca del metro (fixture de test)",
};

function cuadrado(id: string, nombre: string, zonaPRC: string, [lng, lat]: [number, number]): Zona {
  const d = 0.002;
  return {
    id,
    nombre,
    zonaPRC,
    centroide: [lng, lat],
    geometria: {
      type: "Polygon",
      coordinates: [[[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]]],
    },
  };
}

export const ZONAS_PROVIDENCIA: Zona[] = [
  cuadrado(ZONA_BARROS_BORGONO, "Barrio Barros Borgoño, Metro Manuel Montt (fixture)", "UpR/Er", [-70.619, -33.429]),
  cuadrado(ZONA_ZUSP, "Sector patrimonial ZUSP (fixture)", "ZUSP", [-70.627, -33.433]),
  cuadrado("fixture-prov-c1", "Zona comercial C1 (fixture)", "FIX-C1", [-70.611, -33.425]),
  cuadrado("fixture-prov-c2", "Zona comercial C2 (fixture)", "FIX-C2", [-70.605, -33.422]),
  cuadrado("fixture-prov-c3", "Zona comercial C3 (fixture)", "FIX-C3", [-70.598, -33.428]),
  cuadrado("fixture-prov-c4", "Zona comercial C4 (fixture)", "FIX-C4", [-70.592, -33.432]),
];

/** Puntajes por zona y dimensión (fixture): Barros Borgoño es la mejor sin filtro normativo. */
export const PUNTAJES_PROVIDENCIA: Partial<Record<FactorId, Record<string, number>>> = {
  demanda: {
    [ZONA_BARROS_BORGONO]: 95,
    [ZONA_ZUSP]: 85,
    "fixture-prov-c1": 80,
    "fixture-prov-c2": 70,
    "fixture-prov-c3": 60,
    "fixture-prov-c4": 50,
  },
  competencia: {
    [ZONA_BARROS_BORGONO]: 92,
    [ZONA_ZUSP]: 80,
    "fixture-prov-c1": 75,
    "fixture-prov-c2": 70,
    "fixture-prov-c3": 65,
    "fixture-prov-c4": 55,
  },
  costo: {
    [ZONA_BARROS_BORGONO]: 70,
    [ZONA_ZUSP]: 75,
    "fixture-prov-c1": 70,
    "fixture-prov-c2": 80,
    "fixture-prov-c3": 85,
    "fixture-prov-c4": 90,
  },
  acceso_metro: {
    [ZONA_BARROS_BORGONO]: 98,
    [ZONA_ZUSP]: 85,
    "fixture-prov-c1": 85,
    "fixture-prov-c2": 75,
    "fixture-prov-c3": 70,
    "fixture-prov-c4": 60,
  },
};

export const REGLAS_PRC_PROVIDENCIA: Record<string, ReglaNormativaMock> = {
  "UpR/Er": {
    permitido: false,
    articulo: ARTICULO_UPR_ER,
    razon:
      "La Ordenanza Local del PRC de Providencia prohíbe en la zona UpR/Er los restaurantes diurnos y nocturnos, salvo como complemento de hoteles.",
    fuente: FUENTE_PRC_PROVIDENCIA,
  },
  ZUSP: {
    permitido: "ambiguo",
    razon: "Zona de uso de suelo patrimonial (ZUSP): el uso no se puede afirmar con la tabla del PRC. Confirmar con la DOM.",
    fuente: { ...FUENTE_PRC_PROVIDENCIA, detalle: "Zona ZUSP" },
  },
};

/** Registro con los mocks parametrizados con este fixture; las zonas FIX-* quedan permitidas. */
export function registroProvidencia(
  reglas: Record<string, ReglaNormativaMock> = REGLAS_PRC_PROVIDENCIA,
): RegistroEvaluadores {
  return {
    normativa: crearEvaluadorNormativaMock({ reglas, prefijosNoPermitidos: [] }),
    ...(Object.fromEntries(FACTORES.map((f) => [f, crearEvaluadorMock(f, PUNTAJES_PROVIDENCIA[f])])) as Record<
      FactorId,
      ReturnType<typeof crearEvaluadorMock>
    >),
  };
}
