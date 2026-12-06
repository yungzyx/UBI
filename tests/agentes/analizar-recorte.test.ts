import { describe, expect, it } from "vitest";
import { analizar } from "@/lib/agentes/analizar";
import { dependenciasDemo } from "@/lib/agentes/dependencias";
import { COMUNAS_PREDETERMINADAS, COMUNAS_UBI, LISTA_COMUNAS, comunaDeZona, esComunaVerificada } from "@/lib/comunas";
import { FACTORES } from "@/lib/factores";
import { zonasDeComuna } from "@/lib/zonas";

// Vercel corta en ~4,5 MB: se deja un margen.
const LIMITE_SIN_UBICACION = 4 * 1024 * 1024;
// Maipú (~6.500 zonas, la comuna más grande) pesa ~4,3 MB con la geometría gruesa: queda bajo los 4,5 MB reales de Vercel.
const LIMITE_COMUNA_MAS_GRANDE = 4.4 * 1024 * 1024;
const TEXTO_SIN_UBICACION = "Quiero abrir un restaurante para trabajadores de oficina con un arriendo de hasta 2 millones";

// Sin comuna se analizan las 7 comunas: con la suite completa en paralelo pasa de los 30 s por defecto.
describe("recorte de evidencia sin ubicación", { timeout: 90_000 }, () => {
  it("toda la comuna cabe holgada bajo el límite de Vercel (4,5 MB): puntajes y normativa para todas, evidencia solo en shortlist, top y destacada", async () => {
    const { resultado } = await analizar(TEXTO_SIN_UBICACION, { ...dependenciasDemo(), llm: null });
    expect(resultado.perfil).not.toHaveProperty("ubicacion");
    expect(resultado.zonas.length).toBeGreaterThan(1000);
    expect(Buffer.byteLength(JSON.stringify(resultado))).toBeLessThan(LIMITE_SIN_UBICACION);
    // Sin comuna ni lugar, la búsqueda se queda en las comunas predeterminadas (las del demo).
    for (const z of resultado.zonas) expect(COMUNAS_PREDETERMINADAS).toContain(comunaDeZona(z.id));

    const destacada = resultado.explicacion.descartadaDestacada?.zona;
    const conservar = new Set([...resultado.finalistas, ...(destacada ? [destacada] : [])]);
    for (const t of resultado.top) expect(conservar.has(t.zona)).toBe(true);
    const conPeso = FACTORES.filter((f) => resultado.perfil.pesos[f] > 0);
    for (const z of resultado.todas) {
      // Las finalistas viajan con el vector completo; las demás solo con los factores que pesan.
      expect(Object.keys(z.puntajes)).toHaveLength(conservar.has(z.zona) ? FACTORES.length : conPeso.length);
      expect(z.normativa.razon).toBeTruthy();
      if (conservar.has(z.zona)) {
        expect(z.resultados).toHaveLength(7);
        expect([z.normativa, ...z.resultados].every((r) => r.evidencia.length > 0)).toBe(true);
      } else {
        expect(z.resultados).toEqual([]);
        expect(z.normativa.evidencia).toEqual([]);
        expect(z.normativa.fuente).toEqual([]);
      }
    }
    for (const d of resultado.descartadas) {
      expect(d.normativa.articulo).toBeTruthy();
      expect(d.normativa.evidencia.length > 0).toBe(d.zona === destacada);
    }
    for (const t of resultado.top) expect(t.resultados.every((r) => r.evidencia.length > 0)).toBe(true);
  });

  // Vercel corta las respuestas en ~4,5 MB: la comuna con más zonas (hoy La Florida o Maipú) es el peor caso.
  it("la comuna con más zonas, nombrada por el usuario, también cabe bajo el límite de Vercel", async () => {
    const [grande] = [...LISTA_COMUNAS].sort((a, b) => zonasDeComuna(b).length - zonasDeComuna(a).length);
    const nombre = COMUNAS_UBI[grande].nombre;
    const { resultado } = await analizar(`${TEXTO_SIN_UBICACION} en ${nombre}`, { ...dependenciasDemo(), llm: null });
    expect(resultado.zonas.length).toBeGreaterThan(zonasDeComuna(grande).length / 2);
    expect(Buffer.byteLength(JSON.stringify(resultado))).toBeLessThan(LIMITE_COMUNA_MAS_GRANDE);
  });

  it("una comuna con normativa inferida (datos sintetizados), nombrada por el usuario, también se analiza", async () => {
    expect(esComunaVerificada("vitacura")).toBe(false);
    const { resultado } = await analizar(`${TEXTO_SIN_UBICACION} en Vitacura`, { ...dependenciasDemo(), llm: null });
    expect(resultado.perfil).toMatchObject({ comuna: "vitacura" });
    const enVitacura = resultado.zonas.filter((z) => comunaDeZona(z.id) === "vitacura");
    expect(enVitacura.length).toBeGreaterThan(zonasDeComuna("vitacura").length / 2);
  });

  it("con ubicación no recorta", async () => {
    const { resultado } = await analizar("Restaurante cerca del Metro Manuel Montt", { ...dependenciasDemo(), llm: null });
    expect(resultado.perfil).toMatchObject({ ubicacion: { referencia: "Metro Manuel Montt" } });
    expect(resultado.todas.every((z) => z.resultados.every((r) => r.evidencia.length > 0))).toBe(true);
  });
});
