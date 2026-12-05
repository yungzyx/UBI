import { zonasMock } from "@/lib/mock";
import { PantallaPrincipal } from "./PantallaPrincipal";

export default function Home() {
  return <PantallaPrincipal zonas={zonasMock} />;
}
