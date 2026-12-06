# UBI: contratos entre módulos y reparto del repo

Fuente de verdad del proyecto: [AGENTS.md](../AGENTS.md). Este archivo fija **cómo se hablan los módulos**, para que el equipo trabaje en paralelo sin pisarse. Estos tipos viven en `src/lib/types.ts`. Cualquiera puede cambiarlos, pero en el mismo commit actualiza este archivo, los mocks de `data/mock/` y todo el código que los use, con `pnpm typecheck` y `pnpm test` en verde.

## Stack (fijado)
Next.js (App Router) + TypeScript, MapLibre GL, Turf.js, Vitest, Zod, Motion y GSAP (UI), datos precargados en `data/` (GeoJSON/JSON). Deploy en Vercel.

## Módulos, carpetas y persona
Orientación para repartirse el trabajo, no permisos: cualquiera puede tocar cualquier carpeta y sube directo a `main`. Los pendientes de cada persona están en la sección 9 de AGENTS.md.

| Carpeta | Módulo · persona |
| --- | --- |
| `data/`, `scripts/datos/`, `src/lib/zonas.ts`, `src/lib/evaluadores/`, `src/lib/normativa/` (filtro PRC + Sello) | **Datos y Evaluadores** · 1 |
| `src/lib/motor/`, `src/lib/agentes/` (Intérprete, Explicador, Deliberación, plan B), `src/app/api/analizar/`, `data/demo-cache/` | **Motor y Agentes** · 2 |
| `src/app/(ui)`, `src/components/`, `src/app/api/avisos/`, `src/app/api/reserva/`, `data/avisos.geojson`, `src/lib/pagos/` | **UI, Animación y Marketplace** · 3 |
| `src/app/api/voz/`, `src/lib/voz/`, deploy (el pitch va fuera del repo) | **Pitch, Voz y Deploy** · 4 |
| `src/lib/types.ts`, `package.json`, config, `AGENTS.md`, `README.md`, `docs/` | **Compartido** |

Si dos personas tocan el mismo archivo: `git pull --rebase` antes de subir y resolver el conflicto conservando ambos cambios.

## Flujo de datos
- `POST /api/analizar { texto, planB? }` → Intérprete → `Perfil` (+ `ubicacion`, ver abajo) → zonas en el radio → evaluadores → motor → Explicador y Deliberación (en paralelo) → `ResultadoAnalisis`.
  - Headers de la respuesta: `x-ubi-origen-perfil`, `x-ubi-origen-explicacion` y `x-ubi-origen-deliberacion` (LLM o respaldo), `x-ubi-plan-b` y `x-ubi-caso` cuando se sirvió el plan B.
  - Sin comuna ni ubicación en el texto se analizan **todas las comunas cargadas** y se muestra la comuna de la #1. Con comuna («en Ñuñoa») el top sale solo de esa comuna y, si la mejor zona del motor está en otra, viaja `comparacion` (y esa zona en `zonas`, la única ajena).
- `POST /api/analizar/stream { texto, historial?, planB? }` → el mismo análisis, en vivo, como NDJSON (`application/x-ndjson`, una línea JSON por evento). Ver «Análisis en vivo» abajo. Es lo que usa la pantalla principal.
- `GET /api/analizar/stream` → `{ yaEstaba: boolean, ms: number, zonas: number }`. Calienta la instancia: corre el motor una vez, sin LLM, sobre las comunas predeterminadas (`src/lib/agentes/calentar.ts`). La página lo llama al cargar; repetirlo no recalcula.
- `GET /api/avisos?giro=&zonas=id1,id2&radio=&presupuesto=&superficieMin=` → `AvisoConSello[]`, ordenados por `calce`. Con `radio` (m) incluye también los avisos a esa distancia o menos del centroide de las zonas pedidas. Mezcla los avisos reales de `data/avisos/<comuna>.json` (4 comunas, `datoDeEjemplo: false`) con los predios de ejemplo de `data/avisos.geojson`; cada zona pedida sin ningún aviso recibe un local de ejemplo determinista (`id = "ejemplo-<zona.id>"`, precio = mediana del arriendo/m² real de su comuna). El Sello usa la tabla de usos de la comuna de la zona. A igual `calce`, primero los reales. `giro` es una fila de la tabla de usos (`Perfil.factores.giroNormativa`).

## Catálogo de factores
- `FactorId` es el catálogo fijo (`src/lib/factores.ts`: `FACTORES`, etiquetas y descripciones). El Intérprete elige cuáles aplican (`Perfil.pesos[f] > 0`), sus parámetros y una justificación por factor; el código valida etiquetas OSM contra `data/osm/negocios-meta.json`, acota radios a 150-2000 m y solo acepta un `giroNormativa` que exista en `data/prc-usos.json`.
- El motor solo corre y pondera los factores con peso > 0; en `puntajes`, los que no aplican valen 0. Los «departamentos» de la Deliberación y del radar son `factoresElegidos(perfil.pesos)`.
- Sin `giroNormativa`, la normativa de todas las zonas es `"ambiguo"` (se deriva a la DOM) y ninguna entra al top.
- Sin IA: `factores.origen = "generico"`, pesos iguales, atractores y competencia neutros (50) y la UI muestra `AVISO_SIN_IA`.

## Tipos fuera de `types.ts`
- `PerfilConUbicacion = Perfil & { ubicacion?: { referencia, lat, lng, radioM } }`, en `src/lib/motor/ubicacion.ts`. El Intérprete la llena con un lugar de `data/demo-cache/lugares-providencia.json`, y `analizarZonas` evalúa solo las zonas a `radioM`. Si ninguna cae dentro, se ignora la ubicación.

## Deliberación (`ResultadoAnalisis.deliberacion`, en `src/lib/agentes/deliberacion.ts`)
- Se arma sobre las 3 zonas del `top` (todas son `finalistas`). Por zona, en orden: una `IntervencionAgente` por departamento elegido (`factoresElegidos(perfil.pesos)`, de mayor a menor peso) que tenga evidencia, y al final una de `"normativa"`. Después, el `resumen` del moderador con `zonaGanadora = top[0].zona`.
- **La postura la decide el código** con el percentil de `puntajes`: `a_favor` ≥ 60, `en_contra` ≤ 40, `neutral` entre medio. Normativa: `a_favor` si está permitido.
- El LLM (temperatura 0) solo redacta `texto`. Cada departamento cita solo su evidencia (la de su zona o la del mismo factor en otra zona del top, para comparar). El código valida cifras, fuentes y que no hable de normativa, igual que en el Explicador. El texto de normativa lo escribe el código.
- Lo que no valida cae a la plantilla por intervención o por resumen (`origen: "mixto"`). Sin LLM o si falla, todo sale con plantilla. Hay caché en memoria por la entrada exacta.
- No cambia `puntajes`, `puntajeFinal` ni el orden. Si el top está vacío no hay `deliberacion`, y la UI debe funcionar sin ella.
- Header de `/api/analizar`: `x-ubi-origen-deliberacion` (`llm`, `mixto`, `plantilla` o `sin-top`).

## Seguridad (`src/lib/agentes/seguridad.ts`, S1 de AGENTS.md)
```ts
export interface VeredictoSeguridad {
  veredicto: "permitir" | "bloquear" | "fuera_de_tema" | "fuera_de_alcance" | "fuera_de_cobertura"
    | "varios_negocios" | "falta_contexto";
  motivo: string;                     // corto, para el log y el mensaje; nunca repite el texto del usuario
  origen: "codigo" | "llm";           // filtro de código o Guardián
}
// POST /api/analizar sin análisis → 422, de dos formas:
// · Rechazo: { error; bloqueado: true; veredicto }. error = MENSAJE_BLOQUEO, MENSAJE_FUERA_DE_TEMA (también
//   para un saludo solo, sin LLM) o MENSAJE_FUERA_DE_ALCANCE.
// · Pregunta: { error: pregunta.mensaje; bloqueado: false; pregunta: { mensaje; sugerencias: string[] };
//   origen: "guardian" | "coherencia"; veredicto? }. Header x-ubi-pregunta = origen.
//   - guardian (preguntaDe()): falta_contexto → PREGUNTA_GIRO; fuera_de_cobertura → comunas cargadas;
//     varios_negocios → «UBI analiza un negocio a la vez».
//   - coherencia (src/lib/agentes/coherencia.ts, código): arriendo fuera de $100.000-$100.000.000,
//     superficie fuera de 4-20.000 m², o lugar de una comuna distinta a la nombrada. Solo pregunta por lo que
//     trae el último mensaje; un dato incoherente de mensajes anteriores se descarta (nunca repite la pregunta).
//   La UI guarda el mensaje en el historial para combinarlo con la respuesta.
// Header: x-ubi-seguridad = veredicto. Nunca se sirve el plan B para un texto bloqueado.
// Guardián (src/lib/agentes/guardian.ts, capa 2): corre en paralelo con el Intérprete; su motivo público
// lo fija el código; recibe { texto_usuario, mensajes_anteriores? }. Header x-ubi-guardian = "permitir" | "bloquear" |
// "fuera_de_tema" | "fuera_de_alcance" | "fuera_de_cobertura" | "varios_negocios" | "falta_contexto" | "sin-llm" | "error"
// (no viene si bloqueó el filtro de código o si se sirvió el plan B forzado).
```

## Trámites (`POST /api/tramites`, T2 de AGENTS.md; tipos en `types.ts`)
Código: `src/lib/tramites/` (carga y valida `data/tramites.json`, `seleccionarPasos`: elige por `activadoPor` y ordena por `dependeDe`), `src/lib/agentes/tramites.ts` (Gestor de trámites) y `src/lib/agentes/endpoint-tramites.ts`. Mock: `data/mock/plan-tramites.json`.
```ts
export type CondicionNegocio =
  | "vende_alcohol" | "elabora_alimentos" | "vende_alimentos_envasados"
  | "atiende_publico" | "obras_o_cambio_destino" | "publicidad_exterior";
export type EstadoCondicion = "si" | "no" | "a_confirmar";

export interface Tramite {                      // fila de data/tramites.json, verificada a mano
  id: string;                                   // ej. "patente_comercial"
  nombre: string;
  institucion: string;                          // "Municipalidad de Providencia", "SII", "SEREMI de Salud RM", "DOM"
  paraQue: string;
  requisitos: string[];
  dondeSeHace: { canal: "en_linea" | "presencial" | "consultar"; url?: string }; // consultar: canal no verificado en esa comuna
  dependeDe: string[];                          // ids de trámites que van antes
  activadoPor: { condiciones?: CondicionNegocio[]; girosNormativa?: string[]; siempre?: true };
  plazo?: { texto: string; fuente: Fuente };    // solo con fuente
  costo?: { texto: string; fuente: Fuente };    // solo con fuente
  fuente: Fuente;
  ambito?: "nacional" | "municipal";            // nacional: igual en todas las comunas (SII, SEREMI RM)
  general?: { institucion: string; paraQue?: string; requisitos: string[] }; // municipal: versión para comunas sin guía verificada
  soloEnComuna?: true;                          // propio de la comuna de la tabla (no se ofrece en otras)
  referencia?: string;                          // en un paso generalizado: comuna cuya guía sirvió de referencia
}
// data/tramites.json: { version, comuna, datoDeEjemplo, advertencia?, tramites: Tramite[] } (se valida con Zod al cargar)

export interface PasoTramite extends Tramite {
  aplica: "si" | "puede_aplicar";               // siempre / giro / condición «si» → "si"; condición «a_confirmar» → "puede_aplicar"
  porque: string;                               // lo escribe el código: qué condición o giro lo activa
  explicacion?: string;                         // la redacta el Gestor, solo con los datos del trámite; respaldo: paraQue
}

export interface PlanTramites {
  zona: string;
  giroNormativa?: string;
  normativa: { permitido: true | false | "ambiguo"; razon: string; articulo?: string; fuente: Fuente[] };   // dictamen del código para la zona
  condiciones: { id: CondicionNegocio; estado: EstadoCondicion; justificacion: string }[];   // las 6, en orden fijo
  pasos: PasoTramite[];                         // orden topológico estable por dependeDe; si la zona es "ambiguo", primero los de la DOM
  soluciones: { problema: string; propuesta: string; citas: Fuente[] }[];   // zona prohibida/ambigua, local con otro uso, alcohol
  consultaDOM?: { texto: string; citas: Fuente[] };                        // borrador, si la zona es "ambiguo" o hay obras / cambio de destino
  advertencia: "Guía referencial: la confirmación final corresponde a la municipalidad y a cada institución";
  origen: "llm" | "plantilla";
}
// POST /api/tramites { perfil: Perfil; zona: string; avisoId?: string; alternativas?: { id: string; nombre?: string }[] } → PlanTramites
// La tabla está verificada para Providencia. En otra comuna (tablaParaComuna): los nacionales quedan iguales; los
// municipales usan `general` («Municipalidad de <comuna>, …», canal "consultar", sin plazo ni costo, con `referencia`);
// los `soloEnComuna` no se ofrecen. Ya no hay 409 por comuna.
//   `alternativas`: zonas cercanas del ranking donde el giro sí está permitido (la UI las pasa; van en la solución si la zona está prohibida o es ambigua).
//   400: cuerpo inválido, zona o aviso inexistente · 422: { error, bloqueado: true, veredicto } si perfil.textoOriginal o descripcionGiro traen una inyección
//   503: data/tramites.json todavía no existe · Headers: x-ubi-origen-tramites = origen, x-ubi-seguridad.
```
Reglas: los pasos, requisitos, plazos y costos salen solo de `data/tramites.json`; la normativa de la zona la calcula el código con `perfil.factores.giroNormativa` (si no está en `prc-usos.json`, «ambiguo»). El LLM detecta condiciones (lista cerrada; no puede bajar a «no» lo que implica el giro: bar/botillería → alcohol, restaurante/cafetería/panadería → elabora alimentos) y redacta `explicacion`, `soluciones` y `consultaDOM`. Cada texto se valida: cifras y palabras de plazo o costo solo si están en los datos, sin URLs ni fuga del prompt; lo que no valida vuelve a plantilla, pieza por pieza. Sin LLM: condiciones «a_confirmar» salvo las que implica el giro y `atiende_publico` «si».

## Análisis en vivo (`POST /api/analizar/stream`, `src/lib/agentes/endpoint-stream.ts`)
- Body: `{ texto, historial?: string[] (máx. 5, 1-2000 caracteres c/u), planB? }`. `historial` son los mensajes anteriores de la misma búsqueda: el Intérprete los combina y, si algo se contradice, manda lo más reciente (comuna, presupuesto y superficie salen del último mensaje que los nombra).
- Todo mensaje pasa por Seguridad; un bloqueo responde **422** antes de abrir el stream (igual que `/api/analizar`).
- Eventos (`EventoVivo`), en orden:
  - `{ tipo: "inicio", etapas: ["interprete","motor","textos"], estimacionMs }`
  - `{ tipo: "perfil", perfil, zonasPorAnalizar, comunas, estimacionRestanteMs }`
  - `{ tipo: "ranking", resultado: ResultadoAnalisis sin explicacion ni deliberacion, estimacionRestanteMs }` (el mapa ya puede armar el top)
  - `{ tipo: "resultado", resultado: ResultadoAnalisis, planB?, deliberacionPendiente? }` (último evento, salvo con `deliberacionPendiente: true`: el Explicador terminó antes que la Deliberación y el resultado llega sin `deliberacion`)
  - `{ tipo: "deliberacion", deliberacion?: Deliberacion }`: solo después de un resultado con `deliberacionPendiente`; cierra el stream y la UI la suma al resultado a la vista. No se adelanta para los textos exactos de los casos del demo (pueden terminar en el plan B)
  - `{ tipo: "error", mensaje, planB, bloqueado? }` (último evento si `planB` es `false`)
  - `{ tipo: "pregunta", mensaje, sugerencias }`: UBI necesita una aclaración (Guardián: `falta_contexto`, `fuera_de_cobertura`, `varios_negocios`; o la revisión de coherencia del perfil). Llega después de `inicio` y cierra el stream; la UI muestra la pregunta y manda la respuesta con este mensaje en `historial`.
- Plan B (`?planB=1`, `UBI_PLAN_B` o caída del LLM): repite los 4 eventos del caché con pausas de 0,6 / 1,2 / 1,5 s. Para trabajar la UI sin backend, usar `?planB=1`.
- Cliente: `src/components/vivo/useAnalisisEnVivo.ts` (estado de etapas, historial y `nuevaBusqueda`).

## Tipos
```ts
import type { Polygon, MultiPolygon } from "geojson";

export interface Fuente {
  nombre: string;        // "PRC Providencia, Ordenanza Local", "Censo 2024 INE", "OpenStreetMap"
  detalle?: string;      // artículo, tabla, capa o consulta
  url?: string;
  fecha: string;         // vigencia o fecha de descarga, ISO
}

/** Catálogo fijo de factores (AGENTS.md §4): la IA elige cuáles aplican al negocio y cuánto pesan. */
export type FactorId =
  | "demanda"
  | "atractores"
  | "competencia"
  | "costo"
  | "acceso_metro"
  | "acceso_buses"
  | "acceso_vehicular"
  // Diseño 2026-12-06 (29 factores nuevos): lugares cercanos (conteo OSM con etiquetas fijas)…
  | "oficinas"
  | "colegios"
  | "universidades"
  | "salud"
  | "vida_nocturna"
  | "cultura"
  | "turismo"
  | "grandes_tiendas"
  | "tramites_diarios"
  | "deporte"
  | "mascotas"
  | "belleza"
  | "servicios_auto"
  | "comercio_barrio"
  | "gastronomia"
  | "comunidad"
  | "talleres_oficios"
  | "servicios_publicos"
  // …la calle, el local y el barrio
  | "movimiento_calle"
  | "variedad_comercio"
  | "frente_avenida"
  | "pocos_vecinos"
  | "locales_disponibles"
  | "arriendo_m2"
  | "carga"
  | "estacionamientos"
  | "parques"
  | "bicicleta"
  | "nivel_barrio";
export type Dimension = FactorId | "normativa";
/** Nombre anterior de `FactorId`. */
export type DimensionPonderada = FactorId;

export interface ParametrosFactores {           // los elige la IA; el código los valida (etiquetas del catálogo, radios 150-2000 m)
  demanda?: { publicos: string[]; radioM: number };
  atractores?: { etiquetas: string[]; radioM: number };   // etiquetas OSM "clave=valor" de data/osm/negocios-meta.json
  competencia?: { etiquetas: string[]; radioM: number; sentido: "evitar" | "agrupar" };
}

export interface FactoresPerfil {
  parametros: ParametrosFactores;
  justificacion: Partial<Record<FactorId, string>>;      // una frase por factor elegido, la ve el usuario
  giroNormativa?: string;                       // fila de data/prc-usos.json; sin ella la normativa es "ambiguo" → DOM
  origen: "llm" | "generico";                   // "generico": sin IA, pesos iguales y aviso honesto
}

export interface Perfil {                       // salida del Intérprete, validada con Zod
  giro: string;                                 // código corto del negocio, ej. "tienda_zapatos"; no es un catálogo
  descripcionGiro: string;
  publicoObjetivo: string[];                    // ej. ["familias_jovenes"]
  presupuestoArriendoMensualCLP?: number;
  superficieMinM2?: number;
  pesos: Record<FactorId, number>;              // 0 = el factor no aplica; los elegidos suman 1
  factores: FactoresPerfil;
  textoOriginal: string;
}

export interface Zona {                         // unidad de análisis: manzana del Censo partida por zona PRC
  id: string;
  nombre?: string;
  geometria: Polygon | MultiPolygon;
  centroide: [number, number];                  // [lng, lat]
  zonaPRC?: string;                             // sigla de la ordenanza, ej. "UpR y Er"; sin ella → "ambiguo"
}

export interface Evidencia {
  dato: string;                                 // "Hogares con niños menores de 6 años"
  valor: number | string;
  unidad?: string;
  fuente: Fuente;
}

export interface ResultadoEvaluador {           // { zona, puntaje, evidencia, fuente }
  zona: string;                                 // Zona.id
  dimension: Dimension;
  puntaje: number;                              // 0-100
  evidencia: Evidencia[];
  fuente: Fuente[];
  sinDato?: true;                               // el evaluador no tiene datos para esta zona: el motor le da percentil 50 (neutro)
}

export interface ResultadoNormativa extends ResultadoEvaluador {
  dimension: "normativa";
  permitido: true | false | "ambiguo";          // false → la zona se descarta; "ambiguo" → derivar a la DOM
  razon: string;
  articulo?: string;
}

export type Evaluador = (perfil: Perfil, zonas: Zona[]) => ResultadoEvaluador[];

export interface ZonaRankeada {
  zona: string;
  puntajeFinal: number;                         // suma ponderada 0-100 de `puntajes`
  puntajes: Record<FactorId, number>;           // percentil 0-100 de cada factor entre las zonas analizadas; 0 si no aplica.
                                                // Sin ubicación, las zonas que no son finalistas viajan solo con los factores con peso:
                                                // el cliente los completa con `completarVectores` (src/lib/compat-factores.ts)
  normativa: ResultadoNormativa;
  resultados: ResultadoEvaluador[];            // puntaje crudo y evidencia de cada evaluador
}

export interface ZonaDescartada {
  zona: string;
  normativa: ResultadoNormativa;
  puntajeSinFiltro: number;                     // cuánto habría sacado: alimenta el momento «whoa»
  posicionSinFiltro: number;                    // puesto que habría tenido entre las zonas permitidas si la norma la permitiera (1 = habría sido la #1)
  puntajes: Record<FactorId, number>;           // vector de factores, igual que en ZonaRankeada
}

export interface Explicacion {
  porZona: { zona: string; texto: string; citas: Fuente[] }[];
  descartadaDestacada?: { zona: string; texto: string; citas: Fuente[] };
}

export type Postura = "a_favor" | "en_contra" | "neutral";

export interface IntervencionAgente {
  departamento: Dimension;                      // un factor elegido (peso > 0) o "normativa"
  zona: string;                                 // Zona.id de una zona del top (que está entre los finalistas)
  postura: Postura;                             // la decide el código con el percentil de `puntajes`, no el LLM
  texto: string;                                // solo con la evidencia de ese departamento
  citas: Fuente[];
}

export interface Deliberacion {
  intervenciones: IntervencionAgente[];         // por zona del top, en orden; dentro, departamentos de mayor a menor peso y al final normativa
  resumen: { zonaGanadora: string; texto: string; citas: Fuente[] };   // moderador: por qué gana la #1
  origen: "llm" | "plantilla" | "mixto";
}

export interface ResultadoAnalisis {
  perfil: Perfil;
  zonas: Zona[];                                // geometrías de todas las zonas evaluadas (para el mapa)
  top: ZonaRankeada[];                          // las 3 mejores
  todas: ZonaRankeada[];                        // para colorear el mapa
  descartadas: ZonaDescartada[];
  finalistas: string[];                         // ids de las primeras 8 permitidas (top incluido): base de la deliberación
  explicacion: Explicacion;
  deliberacion?: Deliberacion;                  // opcional: no existe si el top está vacío; la UI debe funcionar sin ella
  comparacion?: ComparacionPreferencia;         // solo si el usuario nombró una comuna y la mejor zona del motor está en otra
}

// Preferencia del usuario frente a la mejor opción del motor (src/lib/motor/preferencia.ts).
// La preferencia manda en el top; el motor queda como contraste. La frase la arma el código (plantilla).
export interface ComparacionPreferencia {
  preferencia: { comunas: string[]; mejor?: ZonaRankeada };   // sin `mejor` si en esa comuna no hay zonas permitidas
  motor: { comuna: string; mejor: ZonaRankeada };
  diferencia: { puntajeFinal: number; porFactor: Partial<Record<FactorId, number>> }; // motor − preferencia, 1 decimal, factores con peso > 0
  frase: string;                                              // «Si consideras Ñuñoa, ganarías 9,4 puntos, sobre todo en costo (+45,8)…»
}

export interface Aviso {
  id: string;                                   // real: "<portal>-<hash>"; ejemplo: "ejemplo-<zona.id>" o "aviso-prov-NN"
  direccion: string;
  rolSII?: string;
  coordenadas: [number, number];
  superficieM2: number;
  precioArriendoMensualCLP: number;             // precio pedido en el aviso (o de ejemplo)
  usoActual: string;
  fotos: string[];
  contacto: string;
  datoDeEjemplo: boolean;                       // true: ficticio, se marca «dato de ejemplo»; false: publicado en un portal
  origen?: { portal: string; url: string; fecha: string }; // solo reales: portal, aviso original, fecha de extracción
  descripcion?: string;
}

export interface SelloUBI {
  girosPermitidos: string[];
  zonaPRC: string;
  fuente: Fuente;
  advertencia: "La confirmación final corresponde a la DOM";
}

export interface AvisoConSello extends Aviso {
  zona: string;
  sello: SelloUBI;
  calce: number;                                // 0-100, calce con el perfil
}
```

## Reglas comunes
- Commits chicos directo a `main`, uno por unidad (un evaluador, un componente, un endpoint), con `pnpm typecheck && pnpm test` en verde.
- Mientras un módulo real no exista, se trabaja contra un mock que cumpla estos tipos (`data/mock/`). Los mocks son ficticios (8 hexágonos en Ñuñoa) y **nunca** se usan en el flujo real.
- Toda cifra que se le muestra al usuario lleva su `Fuente`. Los datos de ejemplo van marcados como «dato de ejemplo».
- Hay tests (Vitest) solo para el filtro normativo, el Sello, cada evaluador y el motor de puntaje.
