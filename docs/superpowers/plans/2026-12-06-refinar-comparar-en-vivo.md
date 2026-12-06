# Refinar, comparar y analizar en vivo: plan de implementación

> **Para agentes:** SUB-SKILL REQUERIDA: usar superpowers:executing-plans (ejecución en la misma sesión, elegida por el freeze). Los pasos usan casillas `- [ ]`.

**Objetivo:** permitir conversar para refinar la búsqueda, comparar la preferencia del usuario con la mejor zona del motor y mostrar el análisis en vivo por etapas, con temporizador y animación.

**Arquitectura:** los cambios son aditivos. Lo nuevo es:
- Una función pura de preferencia y comparación en el motor.
- `analizar` emite etapas por callback.
- Un endpoint NDJSON nuevo.
- Un hook y componentes nuevos en la UI.

`/api/analizar`, el plan B y la seguridad siguen igual.

**Tecnologías:** Next.js App Router (`ReadableStream`), TypeScript, Zod, Vitest, MapLibre, motion y GSAP.

**Especificación:** `docs/superpowers/specs/2026-12-06-refinar-comparar-en-vivo-design.md`

## Restricciones globales

- **La preferencia manda en el top.** `comparacion` existe solo si la mejor zona global queda fuera de la preferencia.
- **Sin ubicación se analizan todas las comunas cargadas.** Con ubicación, se mantiene el radio de hoy.
- **Lo que viaja en la respuesta:** `zonas` lleva solo las de la comuna mostrada, el top y la comparación. `todas` y `descartadas` se filtran a esas zonas, y `posicionSinFiltro` se recalcula dentro de ellas.
- **Eventos NDJSON:** `inicio`, `perfil`, `ranking`, `resultado` y `error`. El bloqueo de seguridad responde 422 en JSON antes de empezar el stream.
- **Frase de comparación:** plantilla por código, con cifras tomadas de `diferencia`.

## Foco de revisión

1. Si el historial trae una inyección en un mensaje anterior, se bloquea con 422 aunque el último mensaje sea limpio.
2. Si el usuario dice «quiero Providencia» después de haber dicho «Ñuñoa», manda lo más reciente.
3. Si la preferencia no tiene zonas permitidas, el top queda vacío, la comparación igual muestra la mejor zona global y la UI no se rompe.
4. Si el stream se corta a mitad de camino, la UI muestra el error y permite reintentar; el temporizador no se queda colgado.
5. Si la mejor zona global ya está en la preferencia, no hay `comparacion` y aparece el mensaje «tu preferencia ya es la mejor opción».

---

### Tarea 1: Preferencia y comparación (motor, función pura)

**Archivos:**
- Crear: `src/lib/motor/preferencia.ts`
- Modificar: `src/lib/types.ts` (agregar `ComparacionPreferencia` y `ResultadoAnalisis.comparacion?`)
- Test: `tests/motor-preferencia.test.ts`

**Interfaz que produce:** `aplicarPreferencia(ranking: RankingMotor, preferencia: ComunaUBI | undefined): { ranking: RankingMotor; comparacion?: ComparacionPreferencia; comunasVisibles: ComunaUBI[] }`.

**Reglas:**
- **Sin preferencia:**
  - El top es el global.
  - `comunasVisibles` es la comuna del top[0], o la comuna por defecto si el top está vacío.
- **Con preferencia:**
  - `top`, `todas` y `descartadas` se filtran a la comuna preferida, y `posicionSinFiltro` se recalcula dentro de ella.
  - Si la mejor zona global permitida está fuera de la preferencia, se arma la `comparacion` con `diferencia` = motor − preferencia (`puntajeFinal` y cada factor con peso > 0, redondeado a 1 decimal).
  - `comunasVisibles` es la comuna preferida más la comuna del motor.

Pasos:
- [ ] **Paso 1:** escribir los tests:
  - sin preferencia: top global;
  - con preferencia: top solo dentro de ella;
  - `comparacion` con una diferencia exacta;
  - sin `comparacion` cuando la mejor global ya está dentro;
  - preferencia sin zonas permitidas: top vacío y `comparacion` con `preferencia.mejor` indefinida. Para eso, `preferencia.mejor` se tipa como `ZonaRankeada | undefined`.
- [ ] **Paso 2:** implementar la función.
- [ ] **Paso 3:** correr el test y `npx tsc --noEmit`.
- [ ] **Paso 4:** commit.

### Tarea 2: `analizar` con historial, preferencia y etapas

**Archivos:**
- Modificar: `src/lib/agentes/analizar.ts`
- Modificar: `src/lib/agentes/interprete.ts`
- Test: `tests/agentes/analizar-etapas.test.ts`

**Interfaz que produce:**
- `analizar(texto, deps, opciones?: { historial?: string[]; alEtapa?: (e: EventoEtapa) => void })`.
- `EventoEtapa` es una unión con tres variantes:
  - `{ tipo: "perfil"; perfil; zonasPorAnalizar; comunas }`
  - `{ tipo: "ranking"; resultado: Omit<ResultadoAnalisis, "explicacion" | "deliberacion"> }`
  - `{ tipo: "motor"; ms; zonas }` (para medir)

**Intérprete:** `interpretar(texto, { llm, config, historial })`.
- El JSON del usuario pasa a ser `{ texto_usuario, mensajes_anteriores }`.
- Regla nueva en el prompt: «combina todo; si algo se contradice, manda lo más reciente».
- Sin LLM, se interpreta con `historial.join(". ") + ". " + texto`.
- `comuna = resolverComuna(texto) ?? resolverComuna(último del historial hacia atrás)`.

**Selección de zonas en `acotarAlRadio`:** sin ubicación, se analizan **todas** las zonas. Después, `aplicarPreferencia(ranking, perfil.comuna)` y las zonas del resultado se filtran según `comunasVisibles` más los ids del top y de la comparación.

Pasos:
- [ ] **Paso 1:** escribir los tests con un LLM falso y zonas sintéticas de dos comunas:
  - el callback recibe `perfil` y luego `ranking`, en ese orden;
  - con «en Ñuñoa», el top queda en Ñuñoa y la `comparacion` apunta a Providencia cuando gana allá;
  - el historial pasa al LLM en `mensajes_anteriores`.
- [ ] **Paso 2:** implementar.
- [ ] **Paso 3:** correr toda la suite. Si `analizar.test` o `analizar-recorte` esperan el recorte por comuna, adaptar solo las expectativas al nuevo comportamiento.
- [ ] **Paso 4:** commit.

### Tarea 3: Endpoint `POST /api/analizar/stream`

**Archivos:**
- Crear: `src/lib/agentes/endpoint-stream.ts`
- Crear: `src/app/api/analizar/stream/route.ts`
- Crear: `data/mock/etapas-analisis.ndjson` (generado por `scripts/mock-etapas.ts` desde `data/demo-cache/zapateria-abierta.json`)
- Test: `tests/agentes/endpoint-stream.test.ts`

**Comportamiento:**
- **Entrada:** `{ texto, historial?: string[] (máx. 5, cada uno hasta 2.000 caracteres), planB? }`. Cada mensaje pasa por `normalizarEntrada` y `revisarEntrada`; el primero bloqueado provoca un 422 igual al de `atenderAnalizar`.
- **Plan B forzado** (flag o caso tras una falla): se emiten `inicio`, `perfil`, `ranking` y `resultado` desde el caso, con pausas de 600, 1.200 y 1.500 ms (inyectables con `0` en tests).
- **Estimación:**
  - `MS_POR_ZONA`: valor medido en la última corrida (variable de módulo), con 3 ms por defecto.
  - Intérprete: 2.500 ms con LLM y 50 sin él.
  - Textos: 6.000 ms con LLM y 50 sin él.
- **Errores:** si el pipeline falla después del `perfil`, se emite `error` y, si hay `casoExacto`, su `resultado`.
- **Headers:** `content-type: application/x-ndjson; charset=utf-8`, `cache-control: no-store` y `x-ubi-seguridad: permitir`.

Pasos:
- [ ] **Paso 1:** escribir los tests:
  - el orden de los eventos con un LLM nulo;
  - un 422 cuando hay una inyección en el historial;
  - el plan B emite los 4 eventos;
  - cada línea es un JSON válido.
- [ ] **Paso 2:** implementar y generar el mock.
- [ ] **Paso 3:** correr los tests y `npx tsc --noEmit`.
- [ ] **Paso 4:** commit.

### Tarea 4: Hook y componentes de UI (archivos nuevos)

**Archivos:**
- Crear: `src/components/vivo/useAnalisisEnVivo.ts`
  - Expone `enviar(texto)`, `nuevaBusqueda()` y el estado `{ etapa, perfil, parcial, resultado, historial, estimacion: { finEstimado: number }, error, cargando }`.
  - Lee el NDJSON con `getReader()` y separa por líneas.
- Crear: `src/components/vivo/BarraEtapas.tsx` y su `.module.css`
  - 4 chips de etapa, una barra de progreso y la cuenta regresiva «~N s».
  - Muestra «casi listo» cuando el tiempo estimado ya pasó.
  - Entra con motion.
- Crear: `src/components/vivo/TarjetaComparacion.tsx` y su `.module.css`
  - Lado a lado, «Tu preferencia» frente a «Mejor del motor».
  - Puntaje final grande, las 3 diferencias por factor más grandes con signo y color, la frase y el botón «Ver en el mapa».
- Test: `tests/ui/vivo.test.ts`, para el parser NDJSON (`partirLineas`) y el formato de la cuenta regresiva (`formatearRestante`).

Pasos:
- [ ] **Paso 1:** tests de las funciones puras.
- [ ] **Paso 2:** implementar.
- [ ] **Paso 3:** `npx tsc --noEmit` y los tests.
- [ ] **Paso 4:** commit.

### Tarea 5: Integración y animación del mapa

**Archivos:**
- Modificar: `src/app/(ui)/PantallaPrincipal.tsx`
  - Usar el hook en vez del `fetch` (cambio mínimo).
  - Mostrar `BarraEtapas` mientras carga y `TarjetaComparacion` si hay `comparacion`.
  - Agregar el botón «Nueva búsqueda». El chat agrega mensajes al historial.
- Modificar: `src/components/mapa/MapaZonas.tsx`, de forma aditiva:
  - Recibe la prop `revelado?: { centro: [number, number]; desde: number }`.
  - Con el evento `ranking`:
    - vuelo de cámara al centro;
    - opacidad por zona según la distancia al centro y el tiempo transcurrido (ondas de ~1,5 s);
    - destello rojo en las descartadas;
    - extrusión 3D del top (`fill-extrusion`, altura proporcional al puntaje) con su número.
  - Si la comparación existe, un arco (`line`) entre las dos zonas.
  - Con `prefers-reduced-motion`, todo salta directo al estado final.

Pasos:
- [ ] **Paso 1:** implementar y verificar en el navegador local con `UBI_PLAN_B=1` (el plan B emite las etapas).
- [ ] **Paso 2:** `npx tsc --noEmit` y la suite completa.
- [ ] **Paso 3:** actualizar AGENTS.md (nuevo endpoint, comunas, comparación) y CONTRATOS.md (`ComparacionPreferencia`, eventos).
- [ ] **Paso 4:** commit y push.
