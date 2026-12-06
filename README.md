# UBI · Hack Infra Futuro 2026

Repositorio del equipo para [Hack Infra Futuro](https://hackinfrafuturo.cl), la hackathon presencial de 24 horas organizada por Velum Labs, indies.cl y Alianza Emprende.

- **Fecha:** 5 y 6 de diciembre de 2026
- **Sede:** Universidad del Desarrollo, Las Condes, Santiago
- **Tema:** agentes de IA que funcionan con sistemas reales
- **Track:** Sociedad, Ciudades y Territorio (CCHC)

Otros tracks de la hackathon: Gobierno listo para agentes, Infraestructura para agentes y los tracks de sponsors (Flyra y Payku).

## Proyecto

UBI es una plataforma donde cualquier empresa describe lo que quiere lograr y un sistema de agentes le recomienda el mejor lugar para instalarse, explica con datos reales por qué y la conecta con locales disponibles donde su giro está permitido. El contexto completo está en [AGENTS.md](AGENTS.md) y los contratos entre módulos en [docs/CONTRATOS.md](docs/CONTRATOS.md).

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

- `src/lib/types.ts`: tipos compartidos, copia literal de [docs/CONTRATOS.md](docs/CONTRATOS.md). Si los cambias, actualiza ese archivo y los mocks en el mismo commit.
- `data/mock/`: datos de ejemplo tipados para trabajar en paralelo mientras los módulos reales no existen: `resultado-analisis.json` (8 zonas hexagonales ficticias en Ñuñoa, top 3 y una zona descartada por normativa; Ñuñoa y «cafetería» son solo relleno mientras la comuna y el giro del demo siguen por confirmar), `zonas.json` (geometrías de esas zonas) y `avisos.json` (5 avisos con Sello). Todo es «dato de ejemplo» y sus fuentes van marcadas como mock. `tests/mocks.test.ts` los valida contra los tipos con Zod.
- `src/lib/mock.ts`: los mocks importados con sus tipos.
- `POST /api/analizar` y `GET /api/avisos`: stubs que devuelven los mocks.
- `src/app/(ui)/page.tsx`: página `/` provisoria (título y JSON del mock); la reemplaza el módulo de Mapa, Marketplace y UX.
- Cada carpeta de la tabla de dueños existe con un `index.ts` o `.gitkeep` vacío.

## Deploy

Pendiente: el deploy a Vercel aún no está configurado. Para activarlo, importa el repo en Vercel (framework Next.js, `pnpm install` y `pnpm build` se detectan solos) y carga las variables de `.env.example` en el proyecto.

## Equipo

- [@yungzyx](https://github.com/yungzyx)
