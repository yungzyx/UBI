# Datos de UBI: qué es real y qué es sintetizado

> **DATOS SINTETIZADOS** = inferidos por reglas de código, relleno vacío o ejemplos ficticios. **No son datos oficiales ni verificados.**
> Todo lo demás se descargó de la fuente indicada.

| Carpeta o archivo | Clasificación | Detalle |
| --- | --- | --- |
| `data/zonas-<comuna>.geojson`, `zonas.geojson` | Real | Manzanas del Censo 2024 (INE) cortadas con la capa PRC del MINVU |
| `data/demanda/`, `demanda-ine.json` | Real | Censo 2024 (réplica de SENAPRED) |
| `data/costo/` | Real | Valor del suelo del SII, muestreado cada 250 m en las comunas nuevas |
| `data/accesibilidad/` | Real | GTFS del DTPM (Metro y buses) |
| `data/osm/` | Real | OpenStreetMap vía Overpass (Providencia) |
| `data/normativa/<comuna>/` de **27 comunas** | **Datos sintetizados** | Normativa **inferida** de los campos de usos permitidos y prohibidos de la capa del MINVU (`scripts/datos/prc-inferido.ts`). No es la ordenanza. Lista en `data/normativa/README.md` |
| `data/normativa/` de Santiago, Maipú, San Bernardo, Las Condes, La Florida y Ñuñoa | Real | Leída de su ordenanza |
| `data/competencia/<comuna>-osm.json` de **26 comunas** | **Datos sintetizados** | Archivos vacíos de relleno: Overpass no respondió. Competencia neutra (50) |
| `data/demo-cache/lugares-<comuna>.json` de las comunas nuevas | Parcialmente sintetizado | Solo estaciones de Metro del GTFS; sin barrios ni hitos |
| `data/avisos.geojson` | **Datos sintetizados** | 16 predios reales de OSM con precio, foto y contacto de ejemplo |
| `data/avisos/<comuna>.json` | Real | Avisos de Toctoc y Chilepropiedades (4 comunas) |
| `ejemplo-<zona>` (generado al pedir un local) | **Datos sintetizados** | Local de ejemplo cuando la zona no tiene avisos; se marca en pantalla |
| `data/mock/` | **Datos sintetizados** | Ficticios: 8 hexágonos en Ñuñoa. Solo tests y `/?planB=1` |
| `data/precalculado/` | Derivado | Matriz calculada por los evaluadores del motor |
| `data/tramites.json`, `data/prc-usos.json` | Real | Escritos y verificados a mano con su fuente |
