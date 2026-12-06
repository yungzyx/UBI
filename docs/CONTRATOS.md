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
| `pitch/`, `src/app/api/voz/`, `src/lib/voz/`, deploy | **Pitch, Voz y Deploy** · 4 |
| `src/lib/types.ts`, `package.json`, config, `AGENTS.md`, `README.md`, `docs/` | **Compartido** |

Si dos personas tocan el mismo archivo: `git pull --rebase` antes de subir y resolver el conflicto conservando ambos cambios.

## Flujo de datos
- `POST /api/analizar { texto, planB? }` → Intérprete → `Perfil` (+ `ubicacion`, ver abajo) → zonas en el radio → evaluadores → motor → Explicador → `ResultadoAnalisis`.
  - Headers de la respuesta: `x-ubi-origen-perfil` y `x-ubi-origen-explicacion` (LLM o respaldo), `x-ubi-plan-b` y `x-ubi-caso` cuando se sirvió el plan B.
- `GET /api/avisos?giro=&zonas=id1,id2&radio=&presupuesto=&superficieMin=` → `AvisoConSello[]`, ordenados por `calce`. Con `radio` (m) incluye también los avisos a esa distancia o menos del centroide de las zonas pedidas. `giro` es una fila de la tabla de usos (`Perfil.factores.giroNormativa`).

## Catálogo de factores
- `FactorId` es el catálogo fijo (`src/lib/factores.ts`: `FACTORES`, etiquetas y descripciones). El Intérprete elige cuáles aplican (`Perfil.pesos[f] > 0`), sus parámetros y una justificación por factor; el código valida etiquetas OSM contra `data/osm/negocios-meta.json`, acota radios a 150-2000 m y solo acepta un `giroNormativa` que exista en `data/prc-usos.json`.
- El motor solo corre y pondera los factores con peso > 0; en `puntajes`, los que no aplican valen 0. Los «departamentos» de la Deliberación y del radar son `factoresElegidos(perfil.pesos)`.
- Sin `giroNormativa`, la normativa de todas las zonas es `"ambiguo"` (se deriva a la DOM) y ninguna entra al top.
- Sin IA: `factores.origen = "generico"`, pesos iguales, atractores y competencia neutros (50) y la UI muestra `AVISO_SIN_IA`.

## Tipos fuera de `types.ts`
- `PerfilConUbicacion = Perfil & { ubicacion?: { referencia, lat, lng, radioM } }`, en `src/lib/motor/ubicacion.ts`. El Intérprete la llena con un lugar de `data/demo-cache/lugares-providencia.json`, y `analizarZonas` evalúa solo las zonas a `radioM`. Si ninguna cae dentro, se ignora la ubicación.

## Contrato propuesto: Deliberación (pendiente 4 de AGENTS.md, aún NO está en `types.ts`)
La persona 2 lo agrega a `types.ts` y a este archivo en el mismo commit que el mock. La persona 3 puede construir la UI contra esta forma desde ya.
```ts
export interface IntervencionAgente {
  departamento: Dimension;            // incluye "normativa" para explicar el veto
  zona: string;                       // Zona.id de una de `ResultadoAnalisis.finalistas`
  postura: "a_favor" | "en_contra" | "neutral";
  texto: string;                      // solo con la evidencia de ese departamento
  citas: Fuente[];
}
export interface Deliberacion {
  intervenciones: IntervencionAgente[];
  resumen: { zonaGanadora: string; texto: string; citas: Fuente[] };   // moderador
  origen: "llm" | "plantilla";
}
// ResultadoAnalisis.deliberacion?: Deliberacion   (opcional: la UI debe funcionar sin ella)
```
Reglas: la deliberación no cambia `puntajes`, `puntajeFinal` ni el orden. Las cifras se validan contra la evidencia, igual que en el Explicador.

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
  | "acceso_vehicular";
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
  puntajes: Record<FactorId, number>;           // percentil 0-100 de cada factor entre las zonas analizadas; 0 si no aplica
  normativa: ResultadoNormativa;
  resultados: ResultadoEvaluador[];            // puntaje crudo y evidencia de cada evaluador
}

export interface ZonaDescartada {
  zona: string;
  normativa: ResultadoNormativa;
  puntajeSinFiltro: number;                     // cuánto habría sacado: alimenta el momento «whoa»
  puntajes: Record<FactorId, number>;           // vector de factores, igual que en ZonaRankeada
}

export interface Explicacion {
  porZona: { zona: string; texto: string; citas: Fuente[] }[];
  descartadaDestacada?: { zona: string; texto: string; citas: Fuente[] };
}

export interface ResultadoAnalisis {
  perfil: Perfil;
  zonas: Zona[];                                // geometrías de todas las zonas evaluadas (para el mapa)
  top: ZonaRankeada[];                          // las 3 mejores
  todas: ZonaRankeada[];                        // para colorear el mapa
  descartadas: ZonaDescartada[];
  finalistas: string[];                         // ids de las primeras 8 permitidas (top incluido): base de la deliberación
  explicacion: Explicacion;
}

export interface Aviso {
  id: string;
  direccion: string;                            // predio real
  rolSII?: string;
  coordenadas: [number, number];
  superficieM2: number;
  precioArriendoMensualCLP: number;             // dato de ejemplo
  usoActual: string;
  fotos: string[];                              // dato de ejemplo
  contacto: string;                             // dato de ejemplo
  datoDeEjemplo: true;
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
