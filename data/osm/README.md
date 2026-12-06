# data/osm: OpenStreetMap precargado para Providencia

Generado por `node scripts/datos/osm.ts` con **una** consulta a Overpass (la respuesta cruda queda en `scripts/datos/.cache-osm/`, que no se commitea; `--refrescar` la vuelve a bajar). Nada se consulta en vivo durante el demo.

Ámbito: la relación OSM 162983 (Providencia, admin_level=8, código comunal 13123) más 500 m alrededor del límite, para no perder lo que está al otro lado de las avenidas del borde. Todos los archivos son GeoJSON `FeatureCollection` en [lng, lat] (extensión `.json` para poder importarlos desde TypeScript); cada feature trae `osm` (`node/123`, `way/456`) para rastrearla.

| Archivo | Qué trae | Etiquetas OSM |
| --- | --- | --- |
| `limite.json` | Límite comunal (MultiPolygon) | `boundary=administrative`, `admin_level=8` |
| `gastronomia.json` | Locales gastronómicos (puntos; los edificios van en su centro) con `amenity` y `nombre` | `amenity=restaurant\|fast_food\|cafe\|bar\|pub\|food_court` |
| `metro.json` | Accesos (`tipo: "entrada"`) y estaciones (`tipo: "estacion"`) de Metro | `railway=subway_entrance`, `station=subway`, `railway=station` con red Metro |
| `paraderos.json` | Paraderos de bus | `highway=bus_stop`, `public_transport=platform` + `bus=yes` |
| `vias-principales.json` | Vías principales (líneas) con `highway` y `nombre` | `highway=trunk\|primary\|secondary` |
| `meta.json` | `fuente` (tipo `Fuente`, con la fecha de la base OSM), la consulta Overpass exacta y los conteos | |

En código: `import { datosOsm } from "@/lib/evaluadores/osm-datos"`, con `datosOsm.fuente` como `Fuente` de toda cifra que salga de aquí.

Licencia: © colaboradores de OpenStreetMap, [ODbL](https://www.openstreetmap.org/copyright). La cobertura de OSM no es un censo: puede faltar algún local o paradero.
