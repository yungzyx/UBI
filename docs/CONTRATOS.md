# UBI: contratos entre módulos y reparto del repo

Fuente de verdad del proyecto: [AGENTS.md](../AGENTS.md). Este archivo fija **cómo se hablan los módulos**, para que el equipo trabaje en paralelo sin pisarse. Estos tipos viven en `src/lib/types.ts`. Cualquiera puede cambiarlos, pero en el mismo commit actualiza este archivo, los mocks de `data/mock/` y todo el código que los use, con `pnpm typecheck` y `pnpm test` en verde.

## Stack (fijado)
Next.js (App Router) + TypeScript, MapLibre GL, Turf.js, Vitest, Zod (esquema del Intérprete), datos precargados en `data/` (GeoJSON/JSON). Deploy en Vercel.

## Módulos y carpetas
Orientación para repartirse el trabajo, no permisos: cualquiera puede tocar cualquier carpeta y sube directo a `main`.

| Carpeta | Módulo |
| --- | --- |
| `data/`, `scripts/datos/`, `src/lib/evaluadores/`, `src/lib/normativa/` (filtro PRC + Sello) | **Datos y Evaluadores** |
| `src/lib/motor/`, `src/lib/agentes/`, `src/app/api/analizar/` | **Motor y Agentes** |
| `src/app/(ui)`, `src/components/`, `src/app/api/avisos/`, `data/avisos.geojson`, `src/app/api/voz/`, `src/app/api/reserva/`, `src/lib/voz/`, `src/lib/pagos/` | **Mapa, Marketplace y UX** (incluye voz y pago sandbox) |
| `pitch/` (no es código: guion, slides, investigación de competencia) | **Pitch e Investigación** |
| `src/lib/types.ts`, `package.json`, config, `AGENTS.md`, `README.md` | **Integración** (compartido) |

Si dos personas tocan el mismo archivo, `git pull --rebase` antes de subir y resolver el conflicto conservando ambos cambios.

## Flujo de datos
`POST /api/analizar { texto }` → Intérprete → `Perfil` → evaluadores por `Zona` → motor → `ResultadoAnalisis` (con `zonas` y `explicacion`).
`GET /api/avisos?giro=&zonas=id1,id2` → `AvisoConSello[]`, ordenados por `calce`.

## Tipos
```ts
import type { Polygon, MultiPolygon } from "geojson";

export interface Fuente {
  nombre: string;        // "PRC Ñuñoa, Ordenanza Local", "Censo 2024 INE", "OpenStreetMap"
  detalle?: string;      // artículo, tabla, capa o consulta
  url?: string;
  fecha: string;         // vigencia o fecha de descarga, ISO
}

export type Dimension = "normativa" | "demanda" | "competencia" | "costo" | "accesibilidad";
export type DimensionPonderada = Exclude<Dimension, "normativa">;

export interface Perfil {                       // salida del Intérprete, validada con Zod
  giro: string;                                 // código interno del giro del demo, ej. "cafeteria"
  descripcionGiro: string;
  publicoObjetivo: string[];                    // ej. ["familias_jovenes"]
  presupuestoArriendoMensualCLP?: number;
  superficieMinM2?: number;
  pesos: Record<DimensionPonderada, number>;    // suman 1
  textoOriginal: string;
}

export interface Zona {                         // unidad de análisis (manzana INE o hexágono)
  id: string;
  nombre?: string;
  geometria: Polygon | MultiPolygon;
  centroide: [number, number];                  // [lng, lat]
  zonaPRC?: string;                             // código de zona del PRC, ej. "Z-3"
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
  puntajeFinal: number;                         // suma ponderada 0-100
  puntajes: Record<DimensionPonderada, number>;
  normativa: ResultadoNormativa;
  resultados: ResultadoEvaluador[];
}

export interface ZonaDescartada {
  zona: string;
  normativa: ResultadoNormativa;
  puntajeSinFiltro: number;                     // cuánto habría sacado: alimenta el momento «whoa»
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
- PRs chicos contra `main`, uno por unidad (un evaluador, una capa, un endpoint). Nadie hace merge sin el OK de una persona del equipo.
- Mientras el módulo real no exista, cada uno trabaja contra un mock que cumpla estos tipos (`data/mock/resultado-analisis.json`).
- Toda cifra que se le muestra al usuario lleva su `Fuente`. Los datos de ejemplo van marcados como «dato de ejemplo».
- Hay tests (Vitest) solo para el filtro normativo, el Sello, cada evaluador y el motor de puntaje.
