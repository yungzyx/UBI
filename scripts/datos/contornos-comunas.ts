// Contorno de cada comuna cargada, para que el mapa muestre toda la región al entrar.
// Se arma con la envolvente cóncava de los centroides de sus zonas (Censo 2024 × PRC), suavizada y
// con ~80 m de margen: es el área que UBI analiza, no el límite legal de la comuna.
// Uso: bun scripts/datos/contornos-comunas.ts
import { writeFileSync } from "node:fs";
import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { COMUNAS_UBI, LISTA_COMUNAS } from "@/lib/comunas";
import { zonasDeComuna } from "@/lib/zonas";

const features: Feature<Polygon | MultiPolygon, { comuna: string; nombre: string }>[] = [];
for (const comuna of LISTA_COMUNAS) {
  const puntos = turf.featureCollection(zonasDeComuna(comuna).map((z) => turf.point(z.centroide)));
  const casco = turf.concave(puntos, { maxEdge: 0.8, units: "kilometers" }) ?? turf.convex(puntos);
  if (!casco) throw new Error(`sin contorno para ${comuna}`);
  // Cierre morfológico (crecer y luego encoger) para suavizar los dientes del casco cóncavo.
  const crecido = turf.buffer(casco, 0.3, { units: "kilometers" });
  const conMargen = crecido && turf.buffer(crecido, -0.22, { units: "kilometers" });
  if (!conMargen) throw new Error(`sin margen para ${comuna}`);
  const simple = turf.simplify(conMargen, { tolerance: 0.0003, highQuality: true });
  const redondear = (c: unknown): unknown =>
    Array.isArray(c) ? (typeof c[0] === "number" ? c.map((x: number) => Math.round(x * 1e5) / 1e5) : c.map(redondear)) : c;
  simple.geometry.coordinates = redondear(simple.geometry.coordinates) as typeof simple.geometry.coordinates;
  features.push({ type: "Feature", geometry: simple.geometry, properties: { comuna, nombre: COMUNAS_UBI[comuna].nombre } });
  console.log(comuna, zonasDeComuna(comuna).length, "zonas →", JSON.stringify(simple.geometry).length, "bytes");
}
writeFileSync("data/comunas-contorno.json", JSON.stringify({ type: "FeatureCollection", features }) + "\n");
