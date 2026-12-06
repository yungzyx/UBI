# Datos base de UBI: Providencia, giro restaurante

Todo se precarga en `data/`. Nada se consulta en vivo durante el demo.

```bash
node scripts/datos/descargar.ts   # fuentes crudas a scripts/datos/.cache (no se commitea)
node scripts/datos/construir.ts   # escribe data/zonas.geojson, data/prc-zonas.geojson y data/demanda-ine.json
pnpm test scripts/datos           # valida los archivos
```

## Archivos

| Archivo | Qué es | Fuente |
| --- | --- | --- |
| `data/zonas.geojson` | 1.523 zonas de análisis: cada manzana del Censo 2024 de Providencia (881) se parte según las zonas de uso del PRC que la cruzan. Las propiedades son las de `Zona` (`id`, `nombre`, `centroide`, `zonaPRC`) más `zonaMinvu`, `manzana` y `fraccionManzana`. | Censo 2024 INE (cartografía manzana-entidad), capa MINVU del PRC y calles de OSM para el `nombre` |
| `data/prc-zonas.geojson` | Los 478 polígonos del PRC con `zonaMinvu` (código de la capa) y `zonaPRC` (sigla de la ordenanza). | [MINVU, IDE SMA, capa 425](https://ideserver.sma.gob.cl/arcgis/rest/services/IDE/MINVU/MapServer/425) |
| `data/prc-usos.json` | Usos permitidos y prohibidos por zona para restaurante, cafetería, jardín infantil, bar, botillería y panadería. Escrito a mano. | [Ordenanza Local Refundida PRCP 2007, mayo 2025](https://providencia.cl/provi/site/docs/20260105/20260105103237/ordenanza_refundida.pdf), cuadros 32 a 38 |
| `data/demanda-ine.json` | Población y hogares por zona. | Censo 2024 INE (réplica SENAPRED ArcGIS): la [base manzana-entidad del INE](https://censo2024.ine.gob.cl/ine-publica-bases-de-datos-a-nivel-de-manzana-y-cartografia-del-censo-de-poblacion-y-vivienda-2024/), leída del [servicio de SENAPRED](https://visor-grd.senapred.gob.cl/arcgis/rest/services/SIIE/censo2024/MapServer/4) y no del archivo oficial del INE |

## Criterios

- **Trozos de manzana.** En Providencia los frentes de las avenidas suelen ser UpR y ECr o UpEC (restaurante permitido) y los interiores de la misma manzana son UR o UpR y Er (prohibido). Por eso la unidad es manzana × zona PRC. Los trozos de menos de 400 m² o menos del 10 % de la manzana (desfases entre capas) se descartan. La población de la manzana se reparte entre los trozos que quedan en proporción a su superficie.
- **zonaPRC** es la sigla del cuadro 28 (art. 6.2.02): `UR`, `UpR y Er`, `UpR y E`, `UpR y ECr`, `UpEC`, `UpAP e Ir`. Queda **sin zonaPRC**, y por lo tanto el filtro la trata como «ambiguo» con derivación a la DOM:
  - la edificación `IP` de la capa (áreas de protección patrimonial). Ahí rigen las ZUSP del art. 6.2.03, que la capa no distingue;
  - el código `UpR`, que trae la capa MINVU 2019 pero no existe en la ordenanza vigente (seguramente es anterior a las modificaciones N°3 de 2016 y N°6 de 2022). Son unas 160 manzanas;
  - las áreas verdes, los parques, el espacio público, ZIM, ZEMoI y ZE.
- **Vigencia de la capa.** La capa MINVU es de 2019 y la ordenanza es de mayo de 2025. Contrasté a ojo el sector Barros Borgoño con el plano oficial L3 de usos de suelo (https://providencia.cl/provi/site/docs/20260105/20260105112840/l3.pdf): coinciden en frentes UpR y ECr e interiores UpR y Er.

## Verificación de prc-usos.json (a mano, contra la ordenanza)

| Giro | UR (6.2.12, c.32) | UpR y Er (6.2.14, c.34) | UpR y E (6.2.15, c.35) | UpR y ECr (6.2.16, c.36) | UpEC (6.2.17, c.37) | UpAP e Ir (6.2.18, c.38) |
| --- | --- | --- | --- | --- | --- | --- |
| restaurante | prohibido | prohibido (salvo como complemento de hoteles) | permitido | permitido | permitido | permitido |
| cafetería sin patente de alcohol | permitido | permitido | permitido | permitido | permitido | permitido |
| jardín infantil o sala cuna | permitido | permitido | permitido | permitido | permitido | permitido |
| bar, pub o cantina | prohibido | prohibido | prohibido | permitido | permitido | permitido |
| botillería | prohibido | prohibido | prohibido | permitido | permitido | permitido |
| panadería o pastelería | prohibido | permitido | permitido | permitido | permitido | permitido |

## Momento whoa

En Dr. Manuel Barros Borgoño 252 (lng -70.6178, lat -33.4311), a unos 200 m del Metro Manuel Montt, la capa MINVU devuelve el polígono **OBJECTID 186**, zona **`UpR y Er/EA7 pa`**; la zona de análisis es `mz-13123021005011`. El art. 6.2.14, cuadro 34 prohíbe ahí los «restaurantes diurnos y nocturnos, excepto cuando sean complemento de hoteles». El frente de la misma cuadra hacia Av. Manuel Montt (-70.6182, -33.4318; OBJECTID 311, `UpR y ECr/EC2+A8`) sí permite restaurantes.

## Contraste del total del censo

La suma de `n_per` de las 881 manzanas de la réplica da **142.742 personas**. El Reporte Comunal 2026 de la BCN, que cita el Censo 2024, informa **143.974** para Providencia ([BCN](https://www.bcn.cl/siit/reportescomunales/reporpdf.html?anno=2026&idcom=13123)). La diferencia es de 1.232 personas (0,9 %). Puede venir de que una cifra cuente población censada y la otra residentes, o de manzanas innominadas o enmascaradas por secreto estadístico. No está resuelta. Para el evaluador de Demanda no cambia nada, porque normaliza dentro de la comuna.

## Tramos de edad del Censo 2024

El censo publica 0-5, 6-13, 14-17, 18-24, 25-44, 45-59 y 60+. Esos son los tramos que se cargan (`personas_6_13`, `personas_14_17`, etc.), más `personas_total`, `personas_0_5`, `hogares_total` y `hogares_con_menores`. No hay datos para 6-14, 15-29, 30-64 ni 65+, así que el mapeo de públicos del evaluador de Demanda tiene que usar estos tramos.

## Comunas del Gran Santiago (las 30 sumadas después de Providencia y Ñuñoa)
Cada comuna se registra en `scripts/datos/comunas.ts` y pasa por los mismos scripts con `--comuna <slug>`:
`censo-providencia.ts`, `transporte-providencia.ts` (GTFS), `osm-providencia.ts`, `suelo-providencia.ts` (SII), `zonas-comuna.ts`
y la normativa. Cambios para hacerlo rápido:
- `suelo-providencia.ts --grilla 250 --paralelo 3`: una consulta al SII por celda de 250 m en vez de una por manzana.
- `prc-inferido.ts --comuna <slug>`: normativa **inferida** de la capa del MINVU (campos `UPERM`/`UPROH`); `datoDeEjemplo: true`. Las comunas con ordenanza leída (`prc-<slug>.ts`) no la usan.
- `zonas-comuna.ts` con `SIN_CALLES=1` omite Overpass (las zonas quedan sin nombre de calle). `OVERPASS_URL` cambia de servidor en los scripts de OSM.
- `nombres-paraderos.ts`: nombra las zonas que quedaron sin calle con el paradero o estación más cercana del GTFS («Cerca de Copiapó con Lira»; a más de 300 m, «A 450 m de…»). No toca las que ya tienen nombre. Correrlo después de `zonas-comuna.ts` con `SIN_CALLES=1`.
- `lugares-gtfs.ts`: gazetteer mínimo (estaciones de Metro del GTFS) sin Overpass.
- `registrar-comunas.ts`: escribe los `*.generado.ts` que conectan al motor las comunas con todos sus archivos.
