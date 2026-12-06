# UBI · Hack Infra Futuro 2026

Repositorio del equipo para [Hack Infra Futuro](https://hackinfrafuturo.cl), la hackathon presencial de 24 horas organizada por Velum Labs, indies.cl y Alianza Emprende.

- **Fecha:** 5 y 6 de diciembre de 2026
- **Sede:** Universidad del Desarrollo, Las Condes, Santiago
- **Tema:** agentes de IA que funcionan con sistemas reales
- **Track:** Sociedad, Ciudades y Territorio (CCHC)

Otros tracks de la hackathon: Gobierno listo para agentes, Infraestructura para agentes y los tracks de sponsors (Flyra y Payku).

## Proyecto

El emprendedor describe su negocio con sus palabras y UBI le recomienda las mejores zonas para instalarse, explica con datos reales por qué (Censo 2024, Plan Regulador, OpenStreetMap, SII) y le muestra locales disponibles donde su giro está permitido. El demo es un **restaurante en Providencia**: 1.523 zonas reales, con el Plan Regulador como veto.

- [AGENTS.md](AGENTS.md): contexto completo, arquitectura, datos, estado y pendientes por persona. **Es la fuente de verdad.**
- [docs/CONTRATOS.md](docs/CONTRATOS.md): tipos y APIs entre módulos.
- [docs/decisiones/](docs/decisiones/): decisiones de diseño (departamentos de agentes y consenso).
- [scripts/datos/README.md](scripts/datos/README.md): cómo se construyen las zonas y de dónde sale cada dato.

## Cómo correrlo

Requisitos: Node 24 y pnpm 12 (`corepack enable` toma la versión de `packageManager`).

```bash
pnpm install
cp .env.example .env   # completa las claves; .env nunca se commitea
pnpm dev               # http://localhost:3000
```

| Comando | Qué hace |
| --- | --- |
| `pnpm dev` | Servidor de desarrollo |
| `pnpm typecheck` | TypeScript estricto (`tsc --noEmit`) |
| `pnpm test` | Vitest |
| `pnpm build` | Build de producción de Next.js |

CI (GitHub Actions) corre `install`, `typecheck`, `test` y `build` en cada push a `main`. El equipo trabaja con Claude Code y sube directo a `main` (ver el inicio de [AGENTS.md](AGENTS.md)).

### LLM (Intérprete y Explicador)

El proveedor es **Inkling 2 Mini** de Velum Labs, compatible con la API de OpenAI (`POST /v1/chat/completions`, `Authorization: Bearer <key>`). La key (`rk_live_...`) sale de «Cupones» en platform.hackinfrafuturo.cl. Se configura en `.env`:

| Variable | Uso |
| --- | --- |
| `LLM_API_KEY` | Clave del proveedor. Sin ella, el Intérprete usa su fallback determinista por palabras clave y el Explicador su plantilla sin LLM. |
| `LLM_PROVIDER` | `openai` (cualquier API compatible con OpenAI, el default) o `anthropic`. |
| `LLM_BASE_URL` | Base URL de la API. En `.env.example` viene la de Inkling (`https://inkling.velum.sh/v1`); si va vacía, el código usa `https://api.openai.com/v1`. |
| `LLM_MODEL` | Modelo. En `.env.example` viene `inkling-2-mini`; si va vacío, el código usa `gpt-4o-mini`. |

## Estructura

- `src/lib/types.ts`: tipos compartidos, copia literal del bloque de tipos de [docs/CONTRATOS.md](docs/CONTRATOS.md). Si los cambias, actualiza ese archivo y los mocks en el mismo commit.
- `src/app/api/analizar/` → `src/lib/agentes/`: el pipeline real: Intérprete, motor, Explicador y plan B (`endpoint.ts`, `analizar.ts`).
- `src/lib/motor/`: ranking (`index.ts`), registro de evaluadores (`registro.ts`) y radio por ubicación (`ubicacion.ts`).
- `src/lib/evaluadores/`: Demanda, Competencia, Costo y Accesibilidad. `src/lib/normativa/`: veto del PRC y Sello UBI.
- `src/lib/marketplace/`: lógica de servidor del marketplace (avisos, Sello, calce, zonas de cada aviso). `src/lib/tramites/`: selección y orden de trámites.
- `src/components/`: solo UI (React y CSS), una carpeta por pantalla o panel.
- `src/lib/zonas.ts`: carga las zonas de cada comuna (`data/zonas.geojson` para Providencia, `data/zonas-<comuna>.geojson` para las demás).
- `data/`: datos precargados (zonas, PRC, censo, OSM, costo). `data/demo-cache/`: los 5 casos del plan B y su generador.
- `tests/`: todos los tests, con las mismas carpetas que `src/lib` (`tests/motor/`, `tests/evaluadores/`, `tests/normativa/`, `tests/agentes/`…), más `tests/datos/` para los datos y scripts, y `tests/helpers/` y `tests/fixtures/` compartidos.
- `data/mock/` y `src/lib/mock.ts`: datos **ficticios** (8 hexágonos en Ñuñoa) solo para tests y para la UI sin backend. `tests/mocks.test.ts` los valida contra los tipos.

### Plan B
Si falla el LLM o el pipeline, `POST /api/analizar` sirve uno de los 5 casos de `data/demo-cache/` cuando el texto coincide exacto. Para forzarlo, usa `UBI_PLAN_B=1` en `.env`, `?planB=1`, el header `x-ubi-plan-b: 1` o `planB: true` en el body. Los textos de los casos están en la sección 4 de AGENTS.md.

## Deploy

https://ubi-infrafuturo.vercel.app (proyecto `ubi` en Vercel, conectado a GitHub: cada push a `main` despliega solo). Las variables de `.env.example` se cargan en el proyecto de Vercel.

## Equipo

4 personas, todas con Claude Code y push directo a `main`. El reparto por persona está en la sección 9 de [AGENTS.md](AGENTS.md).

- [@yungzyx](https://github.com/yungzyx)
