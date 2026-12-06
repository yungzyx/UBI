# Propuesta: departamentos de agentes, vector por zona y UI animada

Estado: **propuesta**, 2026-12-06. Complementa [agentes-consenso.md](agentes-consenso.md) (rama `docs-agentes-consenso`) y no la reemplaza. Lo que cambia tipos o la regla 4 de [AGENTS.md](../../AGENTS.md) («el código calcula, el modelo explica») lo decide el responsable de integración con Producto y UIUX.

## La idea del equipo
Por cada factor de decisión hay un «departamento de agentes» que discute si cada zona es recomendable para el giro. Cada departamento entrega un valor, esos valores forman un **vector por zona** y con ese vector se arma el «top-fit»: las mejores ubicaciones, en orden.

## Cómo calza con lo que ya existe
- **El vector ya existe:** `ZonaRankeada.puntajes: Record<DimensionPonderada, number>` (`src/lib/types.ts`) guarda un valor de 0 a 100 por dimensión. Cada evaluador es el «departamento» de su factor.
- **Departamentos:** Demanda (INE), Competencia (OSM), Costo (SII vía Croma y avisos) y Accesibilidad (OSM).
- **Normativa no es un componente del vector, es un veto.** Si el PRC prohíbe el giro, la zona sale (`ZonaDescartada`). Si fuera un valor más, una zona prohibida podría ganar por puntaje en lo demás.
- **Consenso = motor.** `puntajeFinal` = pesos del Perfil · vector. Es determinista y está testeado.

## Por qué el valor de cada departamento no sale de un debate libre entre LLMs
1. **No es reproducible:** el mismo caso da otro ranking en otra corrida y no se puede responder de forma auditable «¿por qué esta y no esa?».
2. **No es comparable entre zonas:** un «70» que deciden agentes distintos en zonas distintas no significa lo mismo.
3. **Escala:** son 1.523 zonas. Varios agentes por zona y por ronda suman miles de llamadas por consulta.
4. **Fuentes:** un agente que argumenta tiende a afirmar cosas sin `Fuente`.

## Flujo propuesto
```
Objetivo del usuario → Intérprete (LLM) → Perfil con pesos por departamento (visibles y editables)
        ↓
Departamentos (código): puntaje base 0-100 por zona, con evidencia y Fuente
        ↓
Normativa (código): veto → ZonaDescartada
        ↓
Motor (código): vector · pesos → ranking → shortlist top 5-8
        ↓
Deliberación (LLM), solo sobre la shortlist: cada departamento habla con su evidencia,
a favor y en contra de cada candidata. Un moderador resume por qué gana la #1.
        ↓
UI: mapa + radar del vector por zona + deliberación + zona vetada en rojo
```

### Opción A (recomendada, respeta la regla 4)
La deliberación **no cambia ningún número**: solo explica las tensiones del vector («Costo: 30% más caro» frente a «Demanda: el doble de familias jóvenes»). Es lo mismo que propone `agentes-consenso.md`.

### Opción B (requiere aprobación del responsable de integración: rompe la regla 4)
Sobre la shortlist, cada departamento puede **ajustar su valor dentro de ±15%** con una razón y una `Fuente` de la evidencia, por factores que el código no capta. Para que siga siendo auditable:
- el ajuste está acotado y se aplica en código (clamp);
- el valor base y el ajustado se muestran los dos;
- se usa temperatura 0 y se cachea por (zona, giro) para que el demo sea reproducible.

Costo aproximado: 4 departamentos × 1-2 rondas sobre la shortlist ≈ 8-12 llamadas por consulta.

## UI y UX: animación para salir del «AI slop»
- **Motion** (`motion.dev`, para React): microinteracciones y entradas, como las tarjetas de deliberación que aparecen agente por agente, el radar del vector creciendo eje por eje, transiciones de layout entre ranking y detalle, y un indicador de «evaluando…» por departamento.
- **GSAP** (`gsap.com`, con ScrollTrigger): secuencias coreografiadas con timeline. Para el **momento whoa**: la zona con mejor `puntajeSinFiltro` se ilumina como ganadora y luego se apaga en rojo cuando entra el veto del PRC, con el artículo citado.
- **Anime.js:** solo si hace falta una animación SVG puntual. No conviene tener tres librerías haciendo lo mismo.
- **MapLibre** (ya está en el repo): las zonas se pintan por departamento en secuencia, con `setPaintProperty` y transiciones, antes del color final por `puntajeFinal`.
- Respetar `prefers-reduced-motion` y que el demo funcione sin animaciones si algo falla.

## Frase para el pitch
«Los números los calcula el código; los agentes los defienden, los cuestionan y te los explican.»

## Impacto por módulo
- **Evaluadores y motor:** ninguno, porque el vector ya existe.
- **Explicador y agentes LLM:** campo de deliberación por agente sobre la shortlist (cambio de tipos, lo aprueba el responsable de integración). La opción B además necesita `puntajeAjustado` y su justificación.
- **UI:** radar por zona, panel de deliberación y secuencia del veto con Motion y GSAP. Requiere agregar las dependencias `motion` y `gsap`.
