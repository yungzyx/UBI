# Parámetros estándar por factor: plan de implementación

> **Para agentes:** SUB-SKILL REQUERIDA: usar superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans para implementar este plan tarea por tarea. Los pasos usan casillas (`- [ ]`) para hacer seguimiento.

**Objetivo:** que el Intérprete pueda elegir `alcance` y `exigencia` por factor, que el motor aplique la exigencia y que existan 3 factores de visión, **sin borrar ni reescribir lo que existe**.

**Arquitectura:** todos los campos nuevos son opcionales. Si faltan, el comportamiento es idéntico al de hoy, así que los casos del plan B y los mocks siguen siendo válidos. La exigencia es una curva que el motor aplica sobre el percentil de cada factor antes de la suma ponderada. Los factores de visión reutilizan `crearEvaluadorConteo` y el mecanismo `sinDato`.

**Tecnologías:** TypeScript, Zod, Vitest y Next.js. Los comandos se corren con `npx vitest run` y `npx tsc --noEmit`.

**Especificación:** `docs/superpowers/specs/2026-12-06-parametros-estandar-design.md`

## Restricciones globales

- **No borrar ni reescribir:** solo se agregan campos, ramas y entradas. `competencia-osm.ts`, `data/giros/catalogo.json` y `aglomeracion.json` **no se tocan** (pedido del usuario: «no borres ni cambies tanto de nada»).
- Los niveles de alcance son cuadra 150, barrio 400, sector 1000 y comuna 2000. El valor por defecto es barrio, y `radioM` del LLM sigue aceptándose.
- Los niveles de exigencia son baja `50 + p/2`, media `p`, alta `p²/100` y crítica `max(0, 2·(p − 50))`. El valor por defecto es media.
- `sinDato` vale 50 **sin curva**. `puntajes` (radar y vector) guarda el percentil **sin curva**.
- Los factores aproximados se rotulan «aproximación» en su evidencia. `ingresos_zona` queda `sinDato` en todas las zonas, con «dato por conectar».

## Foco de revisión

1. Si el LLM manda una exigencia o un alcance desconocido («extrema», «ciudad»), se ignora y quedan los valores por defecto, sin error.
2. Un perfil antiguo, sin `exigencia` ni `alcance` (caché del plan B), da exactamente el mismo ranking que antes.
3. Con exigencia crítica en un factor y todas las zonas bajo el percentil 50, el factor aporta 0 y no da `NaN`.
4. Un factor con exigencia y `sinDato` en una zona deja esa zona en 50, no en 0.
5. Los JSON del plan B y de `data/mock`, migrados con las claves nuevas en 0, siguen pasando `tests/mocks.test.ts`.

---

### Tarea 1: Niveles y curva en `factores.ts` y `types.ts`

**Archivos:**
- Modificar: `src/lib/types.ts` (interfaz `ParametrosFactores`, cerca de la línea 23)
- Modificar: `src/lib/factores.ts` (agregar al final)
- Test: `tests/factores-niveles.test.ts` (nuevo)

**Interfaces que produce:**
- `types.ts`:
  - `export type Alcance = "cuadra" | "barrio" | "sector" | "comuna";`
  - `export type Exigencia = "baja" | "media" | "alta" | "critica";`
- `ParametrosFactores`:
  - `demanda`, `atractores` y `competencia` ganan `alcance?: Alcance`.
  - Se agrega `exigencia?: Partial<Record<FactorId, Exigencia>>`.
- `factores.ts`:
  - `RADIO_ALCANCE: Record<Alcance, number>`
  - `ALCANCES: readonly Alcance[]`
  - `EXIGENCIAS: readonly Exigencia[]`
  - `ETIQUETA_EXIGENCIA: Record<Exigencia, string>` (baja, media, alta, crítica)
  - `aplicarExigencia(p: number, e?: Exigencia): number`

Pasos:

- [ ] **Paso 1: Escribir el test que falla.**
  ```ts
  expect(RADIO_ALCANCE).toEqual({ cuadra: 150, barrio: 400, sector: 1000, comuna: 2000 });
  expect(aplicarExigencia(80)).toBe(80);
  expect(aplicarExigencia(80, "media")).toBe(80);
  expect(aplicarExigencia(80, "baja")).toBe(90);
  expect(aplicarExigencia(80, "alta")).toBe(64);
  expect(aplicarExigencia(80, "critica")).toBe(60);
  expect(aplicarExigencia(30, "critica")).toBe(0);
  expect(aplicarExigencia(100, "critica")).toBe(100);
  ```
- [ ] **Paso 2:** correr `npx vitest run tests/factores-niveles.test.ts`. Resultado esperado: FALLA porque no existen los exports.
- [ ] **Paso 3:** implementar los tipos y los exports. El resultado de `aplicarExigencia` se redondea a 1 decimal.
- [ ] **Paso 4:** correr el mismo test (debe pasar) y luego `npx tsc --noEmit` (sin errores).
- [ ] **Paso 5: Commit** `feat(factores): niveles de alcance y exigencia (aditivo)`.

### Tarea 2: El Intérprete acepta `alcance` y `exigencia`

**Archivos:**
- Modificar: `src/lib/agentes/interprete.ts`
  - `FactoresPerfilSchema`: agregar `alcance` opcional en los 3 factores con parámetros y `exigencia: z.partialRecord(enum FACTORES, enum EXIGENCIAS).optional()`.
  - `FactorLLMSchema`: agregar `alcance: z.string().nullish()` y `exigencia: z.string().nullish()`.
  - Bucle de `perfilDesdeLLM`: aplicar las reglas de abajo.
  - `promptSistema`: agregar dos líneas de catálogo y una regla.
- Test: `tests/agentes/interprete.test.ts` (agregar casos; no modificar los que existen)

**Interfaces:**
- Consume `RADIO_ALCANCE`, `ALCANCES` y `EXIGENCIAS` de la Tarea 1.

**Reglas de `perfilDesdeLLM`:**
- Si `f.alcance` está en `ALCANCES`:
  - `radioM = RADIO_ALCANCE[f.alcance]` y se guarda `alcance` en el parámetro del factor.
  - Si no, se mantiene la lógica actual de `radioM`.
- Si `f.exigencia` está en `EXIGENCIAS` y es distinta de `"media"`, se guarda en `parametros.exigencia[factor]`. Vale para **cualquier** factor con peso > 0, incluidos costo y acceso.
- Cualquier otro valor se ignora en silencio.

**Texto que se agrega al prompt** (en el catálogo, después de la lista de factores):
```
Parámetros comunes, opcionales:
- "exigencia" (cualquier factor): "baja" | "media" | "alta" | "critica" = qué tan bueno tiene que ser ese factor para que la zona le sirva a ESTE negocio (ej. urgencias: acceso_vehicular "critica"; un bar de barrio: acceso_vehicular con peso 0). Por defecto "media".
- "alcance" (demanda, atractores, competencia): "cuadra" (150 m) | "barrio" (400 m) | "sector" (1000 m) | "comuna" (2000 m). Prefiérelo a "radioM".
```

Pasos:

- [ ] **Paso 1: Escribir los tests que fallan.**
  - `acepta alcance y exigencia`: con `demanda: { …, alcance: "sector", exigencia: "alta" }` y `acceso_vehicular: { peso: 0.3, exigencia: "critica" }`, se espera:
    - `parametros.demanda.radioM` igual a 1000;
    - `parametros.demanda.alcance` igual a `"sector"`;
    - `parametros.exigencia` igual a `{ demanda: "alta", acceso_vehicular: "critica" }`.
  - `ignora niveles desconocidos`: `exigencia: "extrema"` y `alcance: "ciudad"` no lanzan error, `parametros.exigencia` queda `undefined` y `radioM` cae al valor que trae o al valor por defecto.
  - `media no se guarda`: `exigencia: "media"` deja `parametros.exigencia` en `undefined`.
- [ ] **Paso 2:** correr `npx vitest run tests/agentes/interprete.test.ts`. Resultado esperado: fallan los 3 casos nuevos y los anteriores siguen pasando.
- [ ] **Paso 3:** implementar las reglas y el texto del prompt.
- [ ] **Paso 4:** correr el mismo test (todo pasa) y luego `npx tsc --noEmit`.
- [ ] **Paso 5: Commit** `feat(interprete): alcance y exigencia por factor (opcionales)`.

### Tarea 3: El motor aplica la exigencia

**Archivos:**
- Modificar: `src/lib/motor/index.ts`, dentro de `calcularRanking`, en el bucle que arma `presentes` (cerca de la línea 165).
- Test: `tests/motor-exigencia.test.ts` (nuevo, con zonas y resultados sintéticos como en `tests/motor-registro.test.ts`).

**Interfaces:**
- Consume `aplicarExigencia` de la Tarea 1 y `perfil.factores?.parametros.exigencia`.

**Cambio:**
- Por cada factor `d`: `pct = sinDato ? PERCENTIL_SIN_DATO : percentiles[d].get(zona)`.
- `puntajes[d] = pct` (sin curva).
- `presentes[d] = sinDato ? pct : aplicarExigencia(pct, exigencia?.[d])`, y eso es lo que entra a `sumaPonderada`.
- Agregar una viñeta en el comentario del bloque que documente la curva.

Pasos:

- [ ] **Paso 1: Escribir los tests que fallan.**
  - `sin exigencia, ranking idéntico`: el mismo perfil con y sin `parametros.exigencia: {}` produce el mismo `top` y los mismos `puntajeFinal`.
  - `crítica cambia el orden`: 3 zonas y 2 factores con peso 0,5 cada uno.
    - Zona A: percentil alto en acceso y bajo en demanda. Zona B: lo inverso.
    - Sin exigencia, empatan o gana B. Con `{ acceso_vehicular: "critica" }`, gana A.
  - `puntajes sin curva`: `top[0].puntajes.acceso_vehicular` es el percentil crudo.
  - `sinDato queda en 50`: una zona `sinDato` en un factor con exigencia `"critica"` aporta 50 a la suma.
- [ ] **Paso 2:** correr `npx vitest run tests/motor-exigencia.test.ts`. Resultado esperado: FALLA.
- [ ] **Paso 3:** implementar el cambio.
- [ ] **Paso 4:** correr `npx vitest run` (toda la suite pasa; los timeouts conocidos de máquina lenta no cuentan) y luego `npx tsc --noEmit`.
- [ ] **Paso 5: Commit** `feat(motor): exigencia por factor como curva sobre el percentil`.

### Tarea 4: Tres factores de visión

**Archivos:**
- Modificar:
  - `src/lib/types.ts`: agregar `"flujo_peatonal" | "vida_nocturna" | "ingresos_zona"` a `FactorId`.
  - `src/lib/factores.ts`: agregarlos al final de `FACTORES`, con su entrada en `ETIQUETA_FACTOR` y `DESCRIPCION_FACTOR`.
  - `src/lib/evaluadores/competencia.ts`: ampliar `ConfigConteo.dimension` a `FactorId`.
  - `src/lib/motor/registro.ts`: 3 entradas nuevas.
  - `src/lib/motor/evaluadores-mock.ts`: 3 entradas en `DATO_POR_DIMENSION`.
  - `src/lib/agentes/interprete.ts`, en `promptSistema`: 3 líneas de catálogo.
- Crear: `src/lib/evaluadores/vision.ts`, que exporta `evaluarFlujoPeatonal`, `evaluarVidaNocturna` y `evaluarIngresosZona` (con export en `evaluadores/index.ts`).
- Crear: `scripts/migrar-factores-vision.ts`. Agrega las 3 claves con valor 0 a cada objeto `pesos` y `puntajes` de `data/demo-cache/*.json` y `data/mock/*.json`. Es idempotente y no cambia nada más.
- Test: `tests/evaluadores/vision.test.ts` (nuevo).

**Interfaces de los evaluadores:**
- `evaluarFlujoPeatonal`:
  - `crearEvaluadorConteo(datosNegocios, { dimension: "flujo_peatonal", nombre: "Comercio y servicios (aproximación de flujo peatonal)", leer })`.
  - `leer` devuelve `{ etiquetas: ETIQUETAS_FLUJO, radioM: RADIO_ALCANCE.barrio, sentido: "atraer" }`.
  - `ETIQUETAS_FLUJO` son las claves de `CONTEO_ETIQUETAS_OSM` que empiezan con `shop=`, más `amenity=cafe|restaurant|fast_food|bank|pharmacy` si existen.
- `evaluarVidaNocturna`: lo mismo con `amenity=bar|pub|nightclub` (las que existan) y el nombre «Bares y locales nocturnos (aproximación de vida nocturna)».
- `evaluarIngresosZona`:
  - Todas las zonas reciben `{ puntaje: 50, sinDato: true }`.
  - La evidencia es `{ dato: "Ingresos de la zona", valor: "dato por conectar: aún no hay una fuente de ingresos por zona" }`.
  - La fuente es «UBI (factor en desarrollo)».
- Los factores de visión siempre usan alcance barrio (400 m) y solo aceptan `exigencia`. Es una decisión para cambiar lo mínimo; la especificación permite alcance y queda para después.

Pasos:

- [ ] **Paso 1: Escribir los tests que fallan.**
  - Flujo y vida nocturna devuelven un resultado por zona con `dimension` correcta, y la evidencia contiene «aproximación».
  - Ingresos devuelve `sinDato: true` en todas las zonas.
  - `tests/motor-registro.test.ts` sigue pasando sin editarlo (compara contra `FACTORES`).
- [ ] **Paso 2:** correr `npx vitest run tests/evaluadores/vision.test.ts`. Resultado esperado: FALLA.
- [ ] **Paso 3:** implementar y luego correr `node scripts/migrar-factores-vision.ts`. Revisar con `git diff --stat data/` que solo cambien esos JSON.
- [ ] **Paso 4:** correr `npx vitest run` (incluye `mocks.test.ts` y `esquema-resultado`; todo pasa) y luego `npx tsc --noEmit`, que obliga a completar todo `Record<FactorId, …>`.
- [ ] **Paso 5: Commit** `feat(factores): flujo peatonal, vida nocturna (aproximaciones) e ingresos (por conectar)`.

### Tarea 5: Nivel visible en el perfil y documentación

**Archivos:**
- Modificar: `src/components/perfil/PerfilInterpretado.tsx`, cerca de la línea 107. Junto a la justificación, si `perfil.factores.parametros.exigencia?.[dimension]` existe, se muestra `<small>exigencia {ETIQUETA_EXIGENCIA[e]}</small>`. Si el factor tiene `alcance`, se muestra el alcance.
- Modificar:
  - `AGENTS.md`, sección 4 (catálogo de factores): agregar los parámetros y los 3 factores, y marcar la especificación como implementada.
  - `docs/CONTRATOS.md`: `ParametrosFactores`.

Pasos:

- [ ] **Paso 1:** implementar la etiqueta. Si hay un test de la UI del perfil en `tests/ui/`, agregar un caso con exigencia.
- [ ] **Paso 2:** correr `npx vitest run` y luego `npx tsc --noEmit`. Todo debe pasar.
- [ ] **Paso 3: Commit y push** `feat(perfil): muestra exigencia y alcance; docs` y luego `git pull --rebase && git push origin main`.
