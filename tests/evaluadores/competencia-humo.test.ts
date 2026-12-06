import type { Perfil } from "@/lib/types";
import { evaluarAtractores } from "@/lib/evaluadores/atractores";
import { evaluarCompetencia } from "@/lib/evaluadores/competencia";
import { humoOsm } from "./humo-osm";

const conParametros = (perfil: Perfil): Perfil => ({
  ...perfil,
  factores: {
    ...perfil.factores,
    parametros: {
      competencia: { etiquetas: ["amenity=restaurant", "amenity=fast_food"], radioM: 400, sentido: "evitar" },
      atractores: { etiquetas: ["office=company", "amenity=university"], radioM: 800 },
    },
  },
});

humoOsm("Competencia", evaluarCompetencia, "competencia", conParametros);
humoOsm("Atractores", evaluarAtractores, "atractores", conParametros);
