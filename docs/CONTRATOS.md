# UBI: contratos entre módulos y reparto del repo

Fuente de verdad del proyecto: [AGENTS.md](../AGENTS.md). Este archivo fija **cómo se hablan los módulos**, de modo que los 3 captains de desarrollo trabajen en paralelo sin pisarse. Estos tipos viven en `src/lib/types.ts`. Para cambiarlos hay que pedírselo a Big Boss (UBIA-6), nunca editarlos por cuenta propia.

## Stack (fijado)
Next.js (App Router) + TypeScript, MapLibre GL, Turf.js, Vitest, Zod (esquema del Intérprete), datos precargados en `data/` (GeoJSON/JSON). Deploy en Vercel.

## Quién es dueño de cada carpeta
| Carpeta | Dueño (captain) |
| --- | --- |
| `data/`, `scripts/datos/`, `src/lib/evaluadores/`, `src/lib/normativa/` (filtro PRC + Sello) | **Datos y Evaluadores**: UBIA-9 |
| `src/lib/motor/`, `src/lib/agentes/`, `src/app/api/analizar/` | **Motor y Agentes**: UBIA-2 |
| `src/app/(ui)`, `src/components/`, `src/app/api/avisos/`, `data/avisos.geojson`, `src/app/api/voz/`, `src/app/api/reserva/`, `src/lib/voz/`, `src/lib/pagos/` | **Mapa, Marketplace y UX** (incluye voz y pago sandbox): UBIA-8 |
| `pitch/` (no es código: guion, slides, investigación de competencia) | **Pitch e Investigación**: UBIA-7 |
| `src/lib/types.ts`, `package.json`, config, `AGENTS.md`, `README.md` | **Big Boss**: UBIA-6 (integración) |

Si un módulo necesita tocar una carpeta ajena, el PR va igual, pero hay que avisarle a Big Boss.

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
  ubicacion?: {                                 // opcional: acota las zonas evaluadas al radio
    referencia: string;                         // texto extraído por el Intérprete, ej. "Metro Manuel Montt"
    lat: number;                                // resuelto por código (gazetteer OSM), no por el LLM
    lng: number;
    radioM: number;                             // por defecto 800
  };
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
