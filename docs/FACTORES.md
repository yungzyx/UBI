# Catálogo de factores de UBI

<!-- Generado desde src/lib/factores.ts. No editar a mano: correr `bun scripts/factores-md.ts` o `ACTUALIZAR_DOCS=1 npx vitest run tests/factores-doc.test.ts`. -->

UBI evalúa cada zona con 36 factores. Para cada negocio, la IA elige los que importan y cuánto pesa cada uno; el código mide cada factor con datos reales y arma el ranking.

- Los 7 factores de base (`demanda`, `atractores`, `competencia`, `costo`, `acceso_metro`, `acceso_buses`, `acceso_vehicular`) llevan parámetros que elige la IA (públicos, tipos de lugar, radio, sentido de la competencia).
- Los demás tienen fijo lo que incluyen y el radio: la IA solo decide si aplican y cuánto pesan.
- La normativa no es un factor: se aplica siempre como filtro. Si el Plan Regulador no permite el giro, la zona se descarta.

## Tu público

### Tu público vive cerca (`demanda`)

- **Qué mide:** ¿Vive cerca la gente a la que le vendes?
- **Incluye:** Personas censadas del público que elige la IA (familias jóvenes, adultos mayores, estudiantes, residentes…)
- **Le sirve a:** almacenes, jardines infantiles, farmacias, cualquier negocio de barrio
- **Dato:** Censo 2024 (INE), personas que viven a un radio de la zona

### Pocos vecinos (`pocos_vecinos`)

- **Qué mide:** ¿Vive poca gente cerca, para tener menos reclamos por ruido?
- **Incluye:** Personas que viven a 300 m (menos es mejor)
- **Le sirve a:** bares, talleres, discotecas, salas de ensayo
- **Dato:** Censo 2024 (INE), personas a 300 m

## Lugares cerca que te traen clientes

### Otros lugares que te traen clientes (`atractores`)

- **Qué mide:** ¿Hay lugares cerca que te traen clientes, que la IA elige para tu negocio?
- **Incluye:** Los tipos de lugar que elige la IA para tu caso (por ejemplo, hospitales para una ortopedia)
- **Le sirve a:** negocios que viven de un lugar específico cercano
- **Dato:** OpenStreetMap (data/osm/negocios.json), conteo a un radio

### Negocios como el tuyo cerca (`competencia`)

- **Qué mide:** ¿Cuántos negocios de tu rubro hay cerca, y te conviene evitarlos o agruparte?
- **Incluye:** Locales de tu mismo rubro (la IA elige cuáles)
- **Le sirve a:** todo negocio con competencia directa, rubros que se agrupan: bares, mueblerías, automotoras
- **Dato:** OpenStreetMap (data/osm/negocios.json), conteo a un radio

### Oficinas y empresas cerca (`oficinas`)

- **Qué mide:** ¿Trabaja mucha gente en oficinas cerca?
- **Incluye:** Empresas, Oficinas públicas, Inmobiliarias, Estudios de abogados, Coworks, ONG y fundaciones
- **Le sirve a:** almuerzos, cafés, imprentas, gimnasios
- **Dato:** OpenStreetMap (data/osm/negocios.json), oficinas a 400 m

### Colegios y jardines infantiles (`colegios`)

- **Qué mide:** ¿Hay colegios o jardines infantiles cerca?
- **Incluye:** Colegios, Jardines infantiles, Salas cuna
- **Le sirve a:** librerías, uniformes, kioscos, colaciones
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 500 m

### Universidades e institutos (`universidades`)

- **Qué mide:** ¿Hay universidades o institutos cerca?
- **Incluye:** Universidades, Institutos profesionales, Centros de formación técnica
- **Le sirve a:** fotocopias, comida barata, residencias estudiantiles
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 800 m

### Centros de salud (`salud`)

- **Qué mide:** ¿Hay hospitales, clínicas o consultas cerca?
- **Incluye:** Hospitales, Clínicas, Consultas médicas, Dentistas, Otros centros de salud
- **Le sirve a:** farmacias, ópticas, ortopedias, cafeterías
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 600 m

### Vida nocturna (`vida_nocturna`)

- **Qué mide:** ¿Hay movimiento de noche cerca?
- **Incluye:** Bares, Pubs, Discotecas
- **Le sirve a:** comida rápida nocturna, botillerías, bares
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 400 m

### Cultura y espectáculos (`cultura`)

- **Qué mide:** ¿Hay teatros, cines o museos cerca?
- **Incluye:** Teatros, Cines, Centros culturales, Museos, Galerías de arte
- **Le sirve a:** restaurantes, cafés, librerías
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 600 m

### Hoteles y turismo (`turismo`)

- **Qué mide:** ¿Hay turistas cerca?
- **Incluye:** Hoteles, Hostales, Casas de huéspedes, Casas de cambio
- **Le sirve a:** souvenirs, tours, restaurantes, cambio de divisas
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 600 m

### Grandes tiendas y supermercados (`grandes_tiendas`)

- **Qué mide:** ¿Hay un mall, supermercado o feria cerca que atraiga público?
- **Incluye:** Malls, Supermercados, Tiendas por departamento, Ferias y mercados
- **Le sirve a:** comercio complementario, servicios rápidos, comida al paso
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 800 m

### Trámites del día a día (`tramites_diarios`)

- **Qué mide:** ¿La gente viene cerca a hacer trámites cotidianos?
- **Incluye:** Bancos, Correos, Farmacias
- **Le sirve a:** kioscos, cafés al paso, servicios rápidos
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 400 m

### Deporte y gimnasios (`deporte`)

- **Qué mide:** ¿Hay gimnasios o centros deportivos cerca?
- **Incluye:** Centros deportivos, Gimnasios, Estadios
- **Le sirve a:** tiendas deportivas, suplementos, juguerías
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 600 m

### Mascotas (`mascotas`)

- **Qué mide:** ¿Hay servicios para mascotas cerca?
- **Incluye:** Veterinarias, Tiendas de mascotas
- **Le sirve a:** peluquerías caninas, veterinarias, tiendas de mascotas
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 600 m

### Belleza y cuidado personal (`belleza`)

- **Qué mide:** ¿Hay peluquerías o centros de estética cerca?
- **Incluye:** Peluquerías, Centros de estética, Tiendas de cosméticos
- **Le sirve a:** barberías, spa, manicure
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 400 m

### Servicios para el auto (`servicios_auto`)

- **Qué mide:** ¿Es una zona de talleres y servicios automotrices?
- **Incluye:** Talleres mecánicos, Repuestos, Neumáticos, Bencineras, Lavados de autos
- **Le sirve a:** talleres, repuestos, lubricentros
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 800 m

### Comercio de barrio (`comercio_barrio`)

- **Qué mide:** ¿Hay comercio cotidiano de barrio cerca?
- **Incluye:** Panaderías, Verdulerías, Carnicerías, Almacenes, Kioscos
- **Le sirve a:** almacenes, servicios de barrio, lavanderías
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 300 m

### Polo gastronómico (`gastronomia`)

- **Qué mide:** ¿Es una zona donde la gente sale a comer?
- **Incluye:** Restaurantes, Cafés, Comida rápida, Heladerías
- **Le sirve a:** pastelerías, heladerías, bares, restaurantes que se agrupan
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 400 m

### Iglesias y centros comunitarios (`comunidad`)

- **Qué mide:** ¿Hay iglesias o centros comunitarios cerca?
- **Incluye:** Templos e iglesias, Centros comunitarios, Centros sociales
- **Le sirve a:** florerías, servicios sociales, comida para eventos
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 600 m

### Talleres y oficios (`talleres_oficios`)

- **Qué mide:** ¿Hay talleres y oficios cerca?
- **Incluye:** Zapateros, Sastres y costureras, Cerrajeros, Reparación de celulares y computadores, Vidrierías, Ferreterías
- **Le sirve a:** maestros, proveedores, reparaciones
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 800 m

### Municipio, tribunales y notarías (`servicios_publicos`)

- **Qué mide:** ¿Hay oficinas públicas, tribunales o notarías cerca?
- **Incluye:** Municipalidades, Tribunales, Oficinas públicas, Notarías
- **Le sirve a:** abogados, gestorías, fotocopias y timbres, cafés al paso
- **Dato:** OpenStreetMap (data/osm/negocios.json), a 800 m

### Parques y plazas (`parques`)

- **Qué mide:** ¿Hay parques o plazas cerca?
- **Incluye:** Parques, Plazas, Juegos infantiles
- **Le sirve a:** cafés, heladerías, jugueterías, arriendo de bicicletas
- **Dato:** OpenStreetMap (data/osm/extra.json), a 400 m

## La calle y el barrio

### Movimiento de gente en la calle (`movimiento_calle`)

- **Qué mide:** ¿Pasa mucha gente por aquí?
- **Incluye:** Todos los comercios y servicios, Paraderos de micro, Accesos de Metro
- **Le sirve a:** ventas por impulso, comida al paso, kioscos
- **Dato:** OpenStreetMap: negocios, paraderos y accesos de Metro a 300 m

### Variedad de comercio (`variedad_comercio`)

- **Qué mide:** ¿Es un barrio comercial con muchos tipos de negocio?
- **Incluye:** Cantidad de tipos distintos de negocio cerca
- **Le sirve a:** tiendas que se benefician de un barrio comercial consolidado
- **Dato:** OpenStreetMap (data/osm/negocios.json), tipos distintos a 300 m

### Frente a una avenida (`frente_avenida`)

- **Qué mide:** ¿Queda frente a una avenida, a la vista de todos?
- **Incluye:** Avenidas y vías principales a 40 m o menos
- **Le sirve a:** tiendas que viven de ser vistas, automotoras, comida rápida
- **Dato:** OpenStreetMap, vías principales: 100 a ≤ 40 m, 0 a ≥ 200 m

## El local

### Locales disponibles (`locales_disponibles`)

- **Qué mide:** ¿Hay locales en arriendo cerca?
- **Incluye:** Avisos de arriendo de locales y oficinas publicados
- **Le sirve a:** cualquiera que necesite instalarse pronto
- **Dato:** Portales de arriendo (data/avisos), avisos a 500 m

## Cómo llegan tus clientes

### Llegar en Metro (`acceso_metro`)

- **Qué mide:** ¿Hay una estación de Metro cerca?
- **Incluye:** Accesos y estaciones de Metro
- **Le sirve a:** clínicas, institutos, negocios de destino
- **Dato:** OpenStreetMap y GTFS de transporte público

### Llegar en micro (`acceso_buses`)

- **Qué mide:** ¿Hay paraderos de micro cerca?
- **Incluye:** Paraderos de buses del transporte público
- **Le sirve a:** servicios de barrio, negocios para público sin auto
- **Dato:** OpenStreetMap y GTFS de transporte público

### Llegar en auto (`acceso_vehicular`)

- **Qué mide:** ¿Hay una vía principal cerca para llegar en auto?
- **Incluye:** Avenidas y vías principales (troncales, primarias y secundarias)
- **Le sirve a:** talleres, ferreterías, negocios que reciben clientes en auto
- **Dato:** OpenStreetMap, vías principales

### Acceso para carga y camiones (`carga`)

- **Qué mide:** ¿Pueden llegar camiones fácil?
- **Incluye:** Autopistas y vías troncales
- **Le sirve a:** bodegas, distribuidoras, ferreterías, mueblerías
- **Dato:** OpenStreetMap, vías troncales y autopistas: 100 a ≤ 300 m, 0 a ≥ 2.000 m

### Estacionamientos (`estacionamientos`)

- **Qué mide:** ¿Hay estacionamientos cerca para tus clientes?
- **Incluye:** Estacionamientos públicos y de superficie
- **Le sirve a:** clínicas, tiendas grandes, restaurantes de destino
- **Dato:** OpenStreetMap (data/osm/extra.json), a 400 m

### Llegar en bicicleta (`bicicleta`)

- **Qué mide:** ¿Hay ciclovías cerca?
- **Incluye:** Ciclovías, Estacionamientos de bicicletas
- **Le sirve a:** cafés, tiendas de bicicletas, comida al paso
- **Dato:** OpenStreetMap (data/osm/extra.json): 100 con ciclovía a ≤ 100 m, 0 a ≥ 600 m

## Lo que cuesta

### Precio del suelo (`costo`)

- **Qué mide:** ¿Qué tan caro es instalarse aquí? Más barato, más puntaje
- **Incluye:** Valor fiscal del suelo por m² (SII)
- **Le sirve a:** negocios con presupuesto ajustado, locales grandes
- **Dato:** SII, Áreas Homogéneas (valor de suelo, no arriendo)

### Arriendo por m² (`arriendo_m2`)

- **Qué mide:** ¿Cuánto cuesta arrendar por m² aquí? Más barato, más puntaje
- **Incluye:** Precio mensual por m² de los avisos cercanos
- **Le sirve a:** negocios con presupuesto ajustado, locales grandes
- **Dato:** Portales de arriendo (data/avisos), mediana a 800 m

### Nivel del barrio (`nivel_barrio`)

- **Qué mide:** ¿Es un barrio de mayor poder adquisitivo? Suelo más caro, más puntaje
- **Incluye:** Valor fiscal del suelo por m² (SII), como indicador del nivel del barrio
- **Le sirve a:** tiendas gourmet, boutiques, servicios premium
- **Dato:** SII, Áreas Homogéneas (el mismo dato de «Precio del suelo», al revés)
