# 29 factores nuevos, descriptivos y con «qué incluye» — diseño

Aprobado por el usuario el 2026-12-06 («Sí, apruebo los 29, parte»; «Sin cometer errores»).

## Intención
UBI tiene que poder describir CUALQUIER pyme. Hoy el catálogo tiene 7 factores. Se agregan 29 para llegar a 36, cada uno con un nombre que entienda cualquier persona y con la lista de **qué incluye**, visible para el usuario (en «Lo que importa») y para el equipo (`docs/FACTORES.md`).

## Metas
- 29 factores nuevos con evaluador real (o «sin dato» honesto si falta el dato en una zona).
- Los 7 actuales cambian de nombre a uno más descriptivo; su `FactorId` no cambia.
- Cada factor tiene en un solo catálogo (`src/lib/factores.ts`): nombre, pregunta (qué mide), qué incluye, a qué negocios le sirve y fuente. De ahí salen la UI, el prompt del Intérprete y `docs/FACTORES.md`.

## No metas
- Zonas sintéticas y las 32 comunas (lo hace un compañero).
- Optimizar el motor (después).
- «Lejos de X» (sentido evitar en factores fijos): feature a futuro, decidido antes.
- Seguridad, crecimiento inmobiliario, accesibilidad universal: el dato es por comuna o no existe.

## Anti-metas
- Que un factor nuevo cuente dos veces lo mismo que otro (por eso no hay factores de público del Censo: ya los cubre «Tu público vive cerca»).
- Que el respaldo sin IA reparta peso entre 36 factores (ilegible y lento).
- Romper el plan B, el stream en vivo o lo que el equipo está editando.

## Restricciones
- Freeze el domingo 08:00–09:30. Cambios aditivos: no se borran ni renombran ids.
- Solo se calculan los factores con peso > 0 (`evaluarZonas`), así que agregar factores no hace más lento el análisis.
- El código calcula y el modelo explica: los factores nuevos no tienen parámetros que elija la IA (ni etiquetas ni radio); la IA solo elige si aplican y cuánto pesan.

## Enfoques considerados
1. **Catálogo único + evaluadores reutilizados (elegido).** Un objeto `CATALOGO_FACTORES` con todo lo descriptivo; `ETIQUETA_FACTOR` y `DESCRIPCION_FACTOR` se derivan de él (no cambia su API). Los 18 factores de «lugares» reutilizan `crearEvaluadorConteo` con etiquetas fijas; el resto reutiliza medidores existentes (vías, Censo, suelo SII, avisos).
2. Factores como parámetros de «atractores» (sin ids nuevos): menos código, pero no se ven como factores, no tienen nombre propio ni peso propio, y la IA los mezclaría. Descartado.
3. Un evaluador nuevo por factor escrito a mano: más control, mucho más código duplicado y más riesgo de error. Descartado.

## Los factores
Ids nuevos (snake_case), en este orden después de los 7 actuales:

| id | Nombre | Qué incluye (etiquetas / dato) | Cómo se mide |
|---|---|---|---|
| oficinas | Oficinas y empresas cerca | `office=*` (todas las que existan) | conteo a 400 m, más es mejor |
| colegios | Colegios y jardines infantiles | `amenity=school`, `amenity=kindergarten`, `amenity=childcare` | conteo a 500 m |
| universidades | Universidades e institutos | `amenity=university`, `amenity=college`, `office=educational_institution` | conteo a 800 m |
| salud | Centros de salud | `amenity=hospital`, `amenity=clinic`, `amenity=doctors`, `amenity=dentist`, `healthcare=*` | conteo a 600 m |
| vida_nocturna | Vida nocturna | `amenity=bar`, `amenity=pub`, `amenity=nightclub` | conteo a 400 m |
| cultura | Cultura y espectáculos | `amenity=theatre`, `amenity=cinema`, `amenity=arts_centre`, `tourism=museum`, `tourism=gallery` | conteo a 600 m |
| turismo | Hoteles y turismo | `tourism=hotel`, `tourism=hostel`, `tourism=guest_house`, `amenity=bureau_de_change` | conteo a 600 m |
| grandes_tiendas | Grandes tiendas y supermercados | `shop=mall`, `shop=supermarket`, `shop=department_store`, `amenity=marketplace` | conteo a 800 m |
| tramites_diarios | Trámites del día a día | `amenity=bank`, `amenity=post_office`, `amenity=pharmacy` | conteo a 400 m |
| deporte | Deporte y gimnasios | `leisure=sports_centre`, `leisure=fitness_centre`, `leisure=stadium` | conteo a 600 m |
| mascotas | Mascotas | `amenity=veterinary`, `shop=pet` | conteo a 600 m |
| belleza | Belleza y cuidado personal | `shop=hairdresser`, `shop=beauty`, `shop=cosmetics` | conteo a 400 m |
| servicios_auto | Servicios para el auto | `shop=car_repair`, `shop=car_parts`, `shop=tyres`, `amenity=fuel`, `amenity=car_wash` | conteo a 800 m |
| comercio_barrio | Comercio de barrio | `shop=bakery`, `shop=greengrocer`, `shop=butcher`, `shop=convenience`, `shop=kiosk` | conteo a 300 m |
| gastronomia | Polo gastronómico | `amenity=restaurant`, `amenity=cafe`, `amenity=fast_food`, `amenity=ice_cream` | conteo a 400 m |
| comunidad | Iglesias y centros comunitarios | `amenity=place_of_worship`, `amenity=community_centre`, `amenity=social_facility` | conteo a 600 m |
| talleres_oficios | Talleres y oficios | `craft=*`, `shop=hardware`, `shop=doityourself` | conteo a 800 m |
| servicios_publicos | Municipio, tribunales y notarías | `amenity=townhall`, `amenity=courthouse`, `office=government`, `office=notary` | conteo a 800 m |
| movimiento_calle | Movimiento de gente en la calle | todos los negocios OSM + paraderos + accesos de Metro | suma a 300 m, más es mejor |
| variedad_comercio | Variedad de comercio | tipos distintos de negocio (etiquetas OSM distintas) | conteo de tipos a 300 m |
| frente_avenida | Frente a una avenida | vías `highway=trunk/primary/secondary` | 100 a ≤ 40 m, baja lineal a 0 en 200 m |
| pocos_vecinos | Pocos vecinos | personas que viven a 300 m (Censo 2024) | percentil inverso: menos es mejor |
| locales_disponibles | Locales disponibles | avisos de arriendo publicados (data/avisos) | conteo a 500 m |
| arriendo_m2 | Arriendo por m² | precio mensual / m² de los avisos cercanos | mediana a 800 m, más barato es mejor; sin avisos → sin dato |
| carga | Acceso para carga y camiones | vías `highway=trunk` y `motorway` | 100 a ≤ 300 m, baja lineal a 0 en 2.000 m |
| estacionamientos | Estacionamientos | `amenity=parking` (data/osm/extra.json) | conteo a 400 m |
| parques | Parques y plazas | `leisure=park`, `leisure=playground` (data/osm/extra.json) | conteo a 400 m |
| bicicleta | Llegar en bicicleta | ciclovías y `amenity=bicycle_parking` (data/osm/extra.json) | 100 con ciclovía a ≤ 100 m, baja a 0 en 600 m |
| nivel_barrio | Nivel del barrio | valor fiscal del suelo SII (el de «Precio del suelo») | percentil directo: suelo más caro, más puntaje; sin muestra → sin dato |

Nombres nuevos de los 7 actuales: demanda «Tu público vive cerca», atractores «Otros lugares que te traen clientes», competencia «Negocios como el tuyo cerca», costo «Precio del suelo», acceso_metro «Llegar en Metro», acceso_buses «Llegar en micro», acceso_vehicular «Llegar en auto».

Los 18 conteos usan el percentil directo de `crearEvaluadorConteo` (sentido «atraer»). Las etiquetas que no existan en los datos se ignoran; un comodín `clave=*` se expande a todas las etiquetas de esa clave presentes en `data/osm/negocios-meta.json`.

## Decisiones (del usuario)
- Los 29 factores, con esos nombres y lo que incluyen.
- Nombres descriptivos y «qué incluye» visible para todos.
- Sin zonas sintéticas ni optimización en este trabajo.

## Decisiones (mías, a revisar)
- `pesosIguales()` (respaldo sin IA) reparte solo entre los 7 factores de siempre (`FACTORES_BASE`); los nuevos quedan en 0.
- Radios fijos por factor (tabla de arriba); la IA no los cambia.
- Estacionamientos, parques y bicicleta salen de una consulta nueva a Overpass (`scripts/datos/osm-extra.ts` → `data/osm/extra.json`) para las comunas de `scripts/datos/comunas.ts`. Si una zona no tiene esos datos, su comuna no está en el archivo y el factor da «sin dato» (percentil neutro), igual que hoy.
- Locales disponibles y arriendo por m² leen todos los `data/avisos/*.json` de las comunas cargadas.
- `docs/FACTORES.md` se genera desde el catálogo (`scripts/factores-md.ts`) y un test verifica que está al día.
- En «Lo que importa», cada factor abierto muestra la pregunta, «Incluye: …», «Le sirve a: …» y la justificación de la IA.
- Los resultados del plan B guardados con 7 pesos se completan con 0 para los factores nuevos al cargarse.

## Lo que queda al implementador
Textos exactos de «Le sirve a» y de la fuente por factor; estilos del bloque «Incluye» siguiendo `PerfilInterpretado.module.css`.
