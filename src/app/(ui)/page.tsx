import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import contornos from "@data/comunas-contorno.json";
import { PantallaPrincipal, type ContornoComuna } from "./PantallaPrincipal";

// Contorno de cada comuna cargada (scripts/datos/contornos-comunas.ts): al entrar se ve toda la región.
const contornosComunas = contornos as FeatureCollection<Polygon | MultiPolygon, ContornoComuna>;

export default function Home() {
  return <PantallaPrincipal contornos={contornosComunas} />;
}
