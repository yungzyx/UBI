import { evaluarAccesoBuses, evaluarAccesoMetro, evaluarAccesoVehicular } from "@/lib/evaluadores/accesibilidad";
import { humoOsm } from "./humo-osm";

humoOsm("Acceso en Metro", evaluarAccesoMetro, "acceso_metro");
humoOsm("Acceso en bus", evaluarAccesoBuses, "acceso_buses");
humoOsm("Acceso en auto", evaluarAccesoVehicular, "acceso_vehicular");
