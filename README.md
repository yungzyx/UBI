<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/marca/ubi-logo-oscuro.svg">
    <img src="public/marca/ubi-logo-claro.svg" alt="UBI" width="180">
  </picture>
</p>

<p align="center">
  <strong>Dónde instalar tu negocio en Santiago, con datos reales y el Plan Regulador revisado.</strong>
</p>

<p align="center">
  <a href="https://ubi-infrafuturo.vercel.app">Demo en vivo</a> ·
  <a href="AGENTS.md">Contexto completo</a> ·
  <a href="docs/README.md">Documentación</a> ·
  <a href="data/README.md">Datos</a>
</p>

<p align="center">
  <a href="https://github.com/yungzyx/UBI/actions/workflows/ci.yml"><img src="https://github.com/yungzyx/UBI/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

---

## Qué es UBI

El emprendedor describe su negocio con sus palabras, escribiendo o hablando. UBI le recomienda las tres mejores zonas para instalarse, explica por qué con datos reales, le muestra locales disponibles donde su giro está permitido y le dice qué permisos y patentes necesita para abrir ahí.

Proyecto del track **Sociedad, Ciudades y Territorio (CCHC)** de [Hack Infra Futuro 2026](https://hackinfrafuturo.cl), la hackathon de 24 horas de Velum Labs, indies.cl y Alianza Emprende (5 y 6 de diciembre de 2026, Universidad del Desarrollo, Santiago).

### El problema

Elegir mal el local es la inversión más cara de una pyme, y a veces se arrienda donde el giro ni siquiera está permitido. La información para decidir existe (Censo, SII, Plan Regulador, mercado), pero está repartida en fuentes que no se hablan entre sí y nadie la cruza para un microemprendedor.

### Qué hace distinto

- **Une demanda y normativa.** Las herramientas de geomarketing cruzan demografía y competencia; las de zonificación muestran los usos del Plan Regulador. UBI une las dos con locales disponibles, en un flujo pensado para la pyme.
- **Sirve para cualquier negocio.** No hay un catálogo de rubros: la IA analiza qué necesita ese negocio y elige, de un catálogo fijo de [36 factores](docs/FACTORES.md), cuáles aplican y cuánto pesa cada uno.
- **El código calcula, el modelo explica.** Puntajes, distancias, filtros normativos y el ranking salen de código determinista y testeado. El LLM interpreta el pedido, explica y delibera, pero nunca cambia un número ni el orden.
- **Todo con su fuente.** Cada cifra que ve el usuario cita su dataset, norma o artículo. Lo que es de ejemplo se rotula en pantalla.

## Cómo probar el demo

1. Abre https://ubi-infrafuturo.vercel.app y espera unos 30 segundos antes de la primera búsqueda (cada deploy parte en frío).
2. Escribe o dicta tu negocio («¿Dónde instalo mi tienda de zapatos en Providencia?») o toca uno de los ejemplos bajo el botón. El análisis tarda entre 15 y 35 segundos.
3. Elige una de las 3 zonas del mapa: verás el porqué con sus fuentes, el radar de factores y el debate de los departamentos.
4. Ajusta la búsqueda con los cambios de un toque («Más cerca del Metro») o escribiendo otro mensaje.
5. «Ver locales disponibles» abre los avisos con Sello UBI; «Qué necesito para abrir aquí» arma el plan de trámites; «Reservar visita» es un pago en modo demostración.

Si el LLM no responde, `/?planB=1` sirve 5 casos precalculados con datos reales.

## Cómo funciona

![Flujo de una consulta](docs/diagramas/flujo-consulta.png)

<sub>Esquema simplificado. En el código, el Guardián corre en paralelo con el Intérprete y el chequeo de coherencia va después de él; el detalle está en la sección 4 de <a href="AGENTS.md">AGENTS.md</a>.</sub>

1. **Filtros de entrada.** Un filtro de código y un agente Guardián separan los pedidos legítimos de los intentos de manipular al sistema. Si falta saber qué negocio es, UBI pregunta.
2. **Intérprete (LLM).** Convierte el texto en un perfil: giro, público, presupuesto, factores con su peso y justificación, y la fila del Plan Regulador que aplica. El código valida cada campo contra listas cerradas.
3. **Motor (código).** Aplica la normativa como veto y calcula cada factor elegido en todas las zonas. El ranking es la suma ponderada de los percentiles. Una zona con normativa ambigua nunca se recomienda: se deriva a la Dirección de Obras Municipales.
4. **Explicador y Deliberación (LLM).** Redactan el porqué de cada zona y un debate entre los «departamentos» (un factor cada uno), usando solo la evidencia que entregó el motor. El código valida cada cifra y cada cita.
5. **Marketplace y trámites.** Los locales disponibles llevan el Sello UBI (los giros permitidos en esa dirección) y el plan de trámites sale de una tabla verificada a mano, ordenada por dependencias.

### Datos

| Dato | Fuente |
| --- | --- |
| Zonas de análisis: manzanas partidas por la zona de uso que las cruza | Censo 2024 (INE) × capa de Planes Reguladores del MINVU |
| Usos permitidos por zona y giro | Ordenanza local de cada comuna, leída en 7 de ellas (la de Providencia, verificada a mano) |
| Población y hogares | Censo 2024 (INE) |
| Negocios, atractores y vías | OpenStreetMap |
| Valor del suelo | SII, vía Croma |
| Metro y buses | GTFS del DTPM |
| Locales disponibles | Avisos de Toctoc y Chilepropiedades, con enlace al original |
| Trámites, permisos y patentes | Leyes, ordenanzas y páginas oficiales (SII, SEREMI de Salud, municipalidad, ChileAtiende) |

UBI cubre las 33 comunas del Gran Santiago. En 7 la normativa está leída de la ordenanza (Providencia, Ñuñoa, Las Condes, La Florida, Santiago, Maipú y San Bernardo). En las otras 26 es inferida de la capa del MINVU y se rotula en pantalla como dato de ejemplo. Qué es real y qué es sintetizado, carpeta por carpeta: [data/README.md](data/README.md).

### Stack

Next.js (App Router) y TypeScript, desplegado en Vercel. MapLibre GL para el mapa, Turf.js para el cálculo espacial, Zod para validar, Vitest para los tests, GSAP y Motion para la animación. LLM: Inkling 2 Mini (Velum Labs). Voz: ElevenLabs Scribe.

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

CI (GitHub Actions) corre `install`, `typecheck`, `test` y `build` en cada push a `main`.

### Variables de entorno

| Variable | Uso |
| --- | --- |
| `LLM_API_KEY` | Clave del proveedor. Sin ella, el Intérprete usa su respaldo por palabras clave y el Explicador su plantilla. |
| `LLM_PROVIDER` | `openai` (cualquier API compatible con OpenAI, el valor por defecto) o `anthropic`. |
| `LLM_BASE_URL` | Base URL de la API. En `.env.example` viene la de Inkling (`https://inkling.velum.sh/v1`); si va vacía, la clave se envía a OpenAI y el análisis cae al respaldo. |
| `LLM_MODEL` | Modelo. En `.env.example` viene `inkling-2-mini`. |
| `ELEVENLABS_API_KEY` | Transcripción de voz. Sin ella, el chat escrito funciona igual. |
| `UBI_PLAN_B` | Opcional: `1` fuerza los casos precalculados. |

### Plan B

Si falla el LLM o el pipeline, `POST /api/analizar` sirve uno de los 5 casos de `data/demo-cache/` cuando el texto coincide exacto. Para forzarlo: `UBI_PLAN_B=1`, `?planB=1`, el header `x-ubi-plan-b: 1` o `planB: true` en el body. Los textos de los casos están en `src/lib/agentes/casos-demo.ts`.

## Estructura del repositorio

```
src/
  app/            Páginas y endpoints (analizar, avisos, tramites, reserva, voz)
  components/     Solo UI (React y CSS), una carpeta por pantalla o panel
  lib/
    agentes/      Pipeline: seguridad, Guardián, Intérprete, Explicador, Deliberación, plan B
    motor/        Ranking, registro de evaluadores y radio por ubicación
    evaluadores/  Un «departamento» por factor: demanda, competencia, costo, accesibilidad…
    normativa/    Veto del Plan Regulador y Sello UBI
    marketplace/  Avisos, Sello y calce con el perfil
    tramites/     Selección y orden de los trámites
    types.ts      Tipos compartidos (copia de docs/CONTRATOS.md)
data/             Datos precargados: zonas, normativa, censo, OSM, costo, avisos, trámites
scripts/datos/    Cómo se descarga y construye cada dato
tests/            Todos los tests, con las mismas carpetas que src/lib
docs/             Contratos, factores, decisiones de diseño, diagramas y marca
```

- [AGENTS.md](AGENTS.md): contexto completo del proyecto (rúbrica, arquitectura, criterios de cada agente, datos, limitaciones y estado). **Es la fuente de verdad**, para personas y para agentes de código.
- [docs/README.md](docs/README.md): índice de la documentación.
- [scripts/datos/README.md](scripts/datos/README.md): cómo se construyen las zonas y de dónde sale cada dato.

## Limitaciones conocidas

- **Demanda solo mide residentes.** El censo no mide población flotante; los públicos que no viven cerca (oficinistas) se miden con atractores de OpenStreetMap.
- **Costo** usa el valor del terreno del SII como aproximación al arriendo.
- **La normativa de 26 comunas es inferida**, no leída de su ordenanza, y así se rotula. La capa de Providencia es de 2019 y su ordenanza de 2025: lo que no calza queda «ambiguo» y se deriva a la DOM.
- **UBI es una guía referencial.** La confirmación final corresponde a la municipalidad y a cada institución. Los pagos son simulados.

## Equipo

4 personas, todas con Claude Code y push directo a `main`. El reparto por persona está en la sección 9 de [AGENTS.md](AGENTS.md).

- [@yungzyx](https://github.com/yungzyx)
