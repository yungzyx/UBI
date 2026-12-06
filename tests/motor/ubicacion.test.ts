import { FACTORES } from "@/lib/factores";
import { describe, expect, it } from "vitest";
import type { Evaluador, FactorId, Zona } from "@/lib/types";
import {
  analizarZonas,
  distanciaM,
  RADIO_UBICACION_M,
  zonasEnRadio,
  type PerfilConUbicacion,
  type RegistroEvaluadores,
} from "@/lib/motor";
import {
  PERFIL_RESTAURANTE,
  registroProvidencia,
  ZONA_BARROS_BORGONO,
  ZONAS_PROVIDENCIA,
} from "../fixtures/providencia-restaurante";

const [BB_LNG, BB_LAT] = ZONAS_PROVIDENCIA.find((z) => z.id === ZONA_BARROS_BORGONO)!.centroide;
const cerca = (radioM: number): PerfilConUbicacion => ({
  ...PERFIL_RESTAURANTE,
  ubicacion: { referencia: "Metro Manuel Montt", lat: BB_LAT, lng: BB_LNG, radioM },
});

function registroQueCuenta(base: RegistroEvaluadores, vistas: Set<string>): RegistroEvaluadores {
  const espia = <E extends Evaluador>(evaluar: E): E =>
    ((perfil, zonas: Zona[]) => {
      zonas.forEach((z) => vistas.add(z.id));
      return evaluar(perfil, zonas);
    }) as E;
  return {
    normativa: espia(base.normativa),
    ...(Object.fromEntries(FACTORES.map((f) => [f, espia(base[f])])) as Record<FactorId, Evaluador>),
  };
}

describe("zonasEnRadio", () => {
  it("sin ubicación devuelve todas las zonas", () => {
    expect(zonasEnRadio(PERFIL_RESTAURANTE, ZONAS_PROVIDENCIA)).toBe(ZONAS_PROVIDENCIA);
  });

  it("con ubicación deja solo las zonas cuyo centroide cae dentro del radio", () => {
    const radio = 1500;
    const dentro = zonasEnRadio(cerca(radio), ZONAS_PROVIDENCIA);
    for (const z of ZONAS_PROVIDENCIA) {
      const d = distanciaM(z.centroide, [BB_LNG, BB_LAT]);
      expect(dentro.includes(z)).toBe(d <= radio);
    }
    expect(dentro.length).toBeGreaterThan(0);
    expect(dentro.length).toBeLessThan(ZONAS_PROVIDENCIA.length);
  });

  it("el radio por defecto es 800 m", () => {
    expect(RADIO_UBICACION_M).toBe(800);
  });
});

describe("analizarZonas con ubicación", () => {
  it("los evaluadores solo ven las zonas dentro del radio", () => {
    const vistas = new Set<string>();
    const perfil = cerca(1500);
    analizarZonas(perfil, ZONAS_PROVIDENCIA, registroQueCuenta(registroProvidencia(), vistas));
    expect([...vistas].sort()).toEqual(zonasEnRadio(perfil, ZONAS_PROVIDENCIA).map((z) => z.id).sort());
  });

  it("todas, top y descartadas quedan dentro del radio, y Barros Borgoño sigue descartada", () => {
    const perfil = cerca(1500);
    const enRadio = new Set(zonasEnRadio(perfil, ZONAS_PROVIDENCIA).map((z) => z.id));
    const r = analizarZonas(perfil, ZONAS_PROVIDENCIA, registroProvidencia());
    for (const z of [...r.todas, ...r.top, ...r.descartadas]) expect(enRadio.has(z.zona)).toBe(true);
    expect(r.todas.length + r.descartadas.length).toBe(enRadio.size);
    expect(r.descartadas[0].zona).toBe(ZONA_BARROS_BORGONO);
  });

  it("sin ubicación evalúa todas las zonas, igual que antes", () => {
    const r = analizarZonas(PERFIL_RESTAURANTE, ZONAS_PROVIDENCIA, registroProvidencia());
    expect(r.todas.length + r.descartadas.length).toBe(ZONAS_PROVIDENCIA.length);
  });
});
