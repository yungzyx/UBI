import type { FeatureCollection, MultiPolygon } from "geojson";
import limite from "@data/osm/limite.json";
import { PantallaPrincipal } from "./PantallaPrincipal";

const contornoComuna = (limite as FeatureCollection<MultiPolygon>).features[0]?.geometry;

export default function Home() {
  return <PantallaPrincipal contornoComuna={contornoComuna} />;
}
