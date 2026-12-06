# Parámetros estándar por factor (diseño corto)

Decidido con Diego, dom 6 dic 2026 ~02:00. Estado: **propuesto, falta aprobación.**

## Por qué

UBI tiene que dar una respuesta personalizada para **cualquier** negocio. Por ejemplo, un bar necesita público joven y le da lo mismo el acceso en auto. Un hospital necesita acceso crítico en auto y no le importa la edad de los vecinos. Hoy eso se expresa solo con el peso y con unos pocos parámetros (`demanda.publicos`). Además, costo y acceso están fijos e iguales para todos. El objetivo es un conjunto **estándar** de parámetros que siga esa lógica y que después pueda crecer hasta cientos de parámetros sin tocar el motor.

## Objetivos, no-objetivos y anti-objetivos

- **Objetivos:**
  - Se mantienen **todos** los factores, incluidos los 3 de acceso por separado.
  - Cada factor tiene un peso y un nivel de exigencia.
  - Los radios pasan a un alcance con nombre.
  - Se suman 3 factores de visión.
- **No-objetivos:** «lejos de esto» (entorno que repele) queda para el futuro, y no se suman comunas.
- **Anti-objetivos:**
  - Plantillas o listas de **establecimientos tipo** que decidan por la IA.
  - Números inventados por el LLM.
  - Cifras sin fuente que se presenten como dato real.

## Enfoques considerados

- **A) Niveles con nombre que el código traduce a números (elegido).** Se pueden auditar, explicar al jurado y validar con una lista cerrada. Crecer es agregar filas a una tabla.
- **B) El LLM elige números directamente.** Lo descartamos porque rompe «el código calcula» y es difícil de justificar.
- **C) Parámetros por tipo de negocio.** Lo descartamos porque es un catálogo de establecimientos tipo.

## Diseño

### 1. Catálogo de factores (10)

| Factor | Pregunta | Parámetros | Dato | Estado |
|---|---|---|---|---|
| Normativa (veto) | ¿Puedo abrir aquí? | `giroNormativa` | PRC | real |
| `demanda` | ¿Mi cliente vive cerca? | `publicos`, `alcance`, `exigencia` | Censo 2024 | real |
| `atractores` | ¿Qué trae gente a la zona? | `etiquetas`, `alcance`, `exigencia` | OSM | real |
| `competencia` | ¿Mis rivales me quitan clientes o me traen? | `etiquetas`, `alcance`, `sentido`, `exigencia` | OSM | real |
| `costo` | ¿Me alcanza? | `exigencia` (= sensibilidad al precio) | SII | real (aproximación) |
| `acceso_metro` | ¿Llega caminando desde el Metro? | `exigencia` | GTFS | real |
| `acceso_buses` | ¿Hay buses frecuentes? | `exigencia` | GTFS | real |
| `acceso_vehicular` | ¿Se llega en auto o ambulancia? | `exigencia` | vías OSM | real |
| `flujo_peatonal` 🆕 | ¿Pasa gente por la vereda? | `alcance`, `exigencia` | aproximación: densidad de comercio y servicios de `data/osm/negocios.json` | **aproximación** (rotulada) |
| `vida_nocturna` 🆕 | ¿La zona vive de noche? | `alcance`, `exigencia` | aproximación: `amenity=bar\|pub\|nightclub` de OSM | **aproximación** (rotulada) |
| `ingresos_zona` 🆕 | ¿Mi cliente puede pagar? | `exigencia` | sin fuente conectada | **`sinDato` en todas las zonas** (percentil 50, «dato por conectar») |

### 2. Parámetros estándar (los elige la IA; el código traduce)

- **`peso`** (ya existe): 0 significa que el factor no aplica, y los pesos elegidos suman 1.
- **`alcance`**, reemplaza a `radioM` como elección de la IA:

  | Nivel | Radio |
  |---|---|
  | cuadra | 150 m |
  | barrio | 400 m (por defecto) |
  | sector | 1.000 m |
  | comuna | 2.000 m |

  El Perfil sigue guardando `radioM` ya resuelto, así los evaluadores no cambian su lectura.
- **`exigencia`**, nueva y común a **todos** los factores: «qué tan bueno tiene que ser este factor para que la zona sirva». Es distinta del peso, que dice cuánto importa el factor.
- **`sentido`** de competencia (evitar o agrupar): lo decide **siempre la IA**.

### 3. Dónde se aplica `exigencia` (punto técnico clave)

El motor convierte el puntaje de cada factor en **percentil entre las zonas** antes de ponderar (`src/lib/motor/index.ts:96`). Por eso, una curva aplicada dentro del evaluador se borra al calcular el percentil. La exigencia se aplica **en el motor, después del percentil y antes de la suma ponderada**:

| Nivel | Curva sobre el percentil `p` | Efecto |
|---|---|---|
| baja | `50 + p/2` | casi no discrimina |
| media | `p` (comportamiento actual, por defecto) | — |
| alta | `p² / 100` | castiga lo mediocre |
| crítica | `max(0, 2·(p − 50))` | solo sirven las mejores zonas |

`sinDato` sigue valiendo 50 **sin curva**, para que una zona sin datos no gane ni pierda. El vector `puntajes` y el radar muestran el percentil **sin curva**. La curva y su nivel quedan en la evidencia o en el detalle del cálculo, para que se pueda auditar.

### 4. Competencia sin catálogo de giros

- El conteo se hace por las **etiquetas OSM** que eligió la IA, con el `alcance` elegido. Se elimina la dependencia de `data/giros/catalogo.json` y el radio fijo de 300 m de `competencia-osm.ts`.
- `data/competencia/aglomeracion.json` deja de pasar por encima del `sentido` de la IA. Se muestra como evidencia citada cuando el giro coincide, y el prompt del Intérprete lo usa como orientación («bienes de comparación se agrupan»).

### 5. Valores por defecto y compatibilidad

- Si la IA omite un parámetro, se usa barrio y media, que equivale al comportamiento actual.
- Los casos del plan B ya guardados siguen siendo válidos sin regenerarse: no traen los factores nuevos, que quedan con peso 0.
- Para regenerarlos hace falta `LLM_API_KEY`.

## Lo que queda a criterio de quien implemente

- Las etiquetas exactas de las aproximaciones de `flujo_peatonal` y `vida_nocturna`, siempre que vayan rotuladas «aproximación» en la evidencia.
- Cómo muestra la UI el nivel (por ejemplo «Metro · crítica») junto al peso en el perfil.
- Los tests:
  - una curva por nivel;
  - competencia con etiquetas fuera del catálogo;
  - bar y hospital con exigencias distintas dan rankings distintos.
