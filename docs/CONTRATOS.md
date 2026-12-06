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
- `GET /api/avisos?giro=&zonas=id1,id2` → `AvisoConSello[]`, ordenados por `calce`. **En `main` todavía devuelve `avisosMock`**; la versión real está en la rama `ui/marketplace`.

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

export type Dimension = "normativa" | "demanda" | "competencia" | "costo" | "accesibilidad";
export type DimensionPonderada = Exclude<Dimension, "normativa">;

export interface Perfil {                       // salida del Intérprete, validada con Zod
  giro: string;                                 // código interno del giro del demo, ej. "restaurante"
  descripcionGiro: string;
  publicoObjetivo: string[];                    // ej. ["familias_jovenes"]
  presupuestoArriendoMensualCLP?: number;
  superficieMinM2?: number;
  pesos: Record<DimensionPonderada, number>;    // suman 1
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
  puntajes: Record<DimensionPonderada, number>; // percentil 0-100 de cada departamento entre las zonas analizadas
  normativa: ResultadoNormativa;
  resultados: ResultadoEvaluador[];            // puntaje crudo y evidencia de cada evaluador
}

export interface ZonaDescartada {
  zona: string;
  normativa: ResultadoNormativa;
  puntajeSinFiltro: number;                     // cuánto habría sacado: alimenta el momento «whoa»
  puntajes: Record<DimensionPonderada, number>; // vector de departamentos, igual que en ZonaRankeada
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
