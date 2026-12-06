import type { Fuente, SelloUBI } from "@/lib/types";

const FECHA_MOCK = "2026-12-05";

const GIROS_COMERCIALES = ["restaurante", "cafeteria", "comercio_menor", "oficina"];

const GIROS_POR_ZONA_PRC: Record<string, string[]> = {
  "Z-2": ["cafeteria", "restaurante", "comercio_menor"],
  "Z-3": ["cafeteria", "restaurante", "comercio_menor"],
  "Z-4": ["cafeteria", "restaurante", "comercio_menor"],
  "Z-5": ["cafeteria", "restaurante", "comercio_menor"],
  "ZR-1": ["vivienda", "areas_verdes"],
  UpEC: GIROS_COMERCIALES,
  "UpR y E": GIROS_COMERCIALES,
  "UpR y Er": ["vivienda", "cafeteria", "oficina"],
};

export function calcularSello(zonaPRC: string | undefined): SelloUBI {
  const zona = zonaPRC ?? "sin zona PRC";
  const fuente: Fuente = {
    nombre: "Plan Regulador Comunal, Ordenanza Local (mock) dato de ejemplo",
    detalle: `Zona ${zona}, cuadro de usos de suelo`,
    fecha: FECHA_MOCK,
  };
  return {
    girosPermitidos: GIROS_POR_ZONA_PRC[zona] ?? [],
    zonaPRC: zona,
    fuente,
    advertencia: "La confirmación final corresponde a la DOM",
  };
}
