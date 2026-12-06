# Decisión de diseño: agentes por factor y consenso auditable

Estado: **adoptada**, 2026-12-06 (propuesta de Diego Lizama y Dev Lizama). Ampliada en [agentes-departamentos-vector.md](agentes-departamentos-vector.md) y resumida en la sección 4 de [AGENTS.md](../../AGENTS.md).

## La idea
Por zona o sector hay varios agentes, uno o más por factor de decisión (normativa, demanda, competencia, costo, accesibilidad). Cada uno opina, con el contexto que tiene, si su zona es la mejor o al menos recomendable para el giro, y entre todos llegan a un consenso: el «top-fit», un orden de las mejores ubicaciones.

## Por qué el orden no lo decide un debate entre LLMs
- **Regla del proyecto:** «El código calcula, el modelo explica». Un ranking que sale de un debate no se puede testear, cambia de una corrida a otra y no permite responder de forma auditable «¿por qué esta y no esa?».
- **Escala:** son 1.523 zonas. Varios agentes por zona que conversan entre sí significan miles de llamadas por consulta, con minutos de espera. No se puede hacer en vivo.
- **Fuentes:** un agente que argumenta tiende a afirmar cosas que no están en la evidencia, y toda cifra tiene que llevar su Fuente.
- **Tiempo:** el freeze de features es a las 03:00 del domingo.

## Cómo se implementa sobre lo que ya existe
1. **Cada evaluador es el agente de su factor.** Tiene su contexto propio (la `evidencia` con su `Fuente`) y emite un veredicto de 0 a 100. Normativa además tiene veto: si el PRC prohíbe el giro, la zona se descarta (`ZonaDescartada`).
2. **El consenso es el motor.** La suma ponderada según los `pesos` del Perfil arma el top-fit de forma determinista y explicable.
3. **La deliberación es una capa visible encima del top 5 a 8.** El Explicador redacta, en la voz de cada agente, lo que su evidencia dice a favor y en contra de cada candidata. Por ejemplo, «Demanda: alta densidad de familias jóvenes (Censo 2024)» frente a «Competencia: N restaurantes a menos de 300 m (OSM)». Así se ven las tensiones y por qué la #1 gana. **El LLM no cambia el orden, solo lo explica**, y solo usa la `evidencia`.

## Valor para la rúbrica
- **Creatividad:** el jurado ve un consejo de agentes especialistas que delibera.
- **Funcionalidad y Complejidad técnica:** el ranking sigue siendo determinista, testeado y con fuentes.
- **Pitch:** «agentes especialistas con datos propios que llegan a un consenso auditable». El debate genuino entre agentes queda como visión a futuro.

## Impacto por módulo
- **Datos y Evaluadores**: ninguno; ya entregan la evidencia por factor.
- **Motor**: ninguno; el consenso es la suma ponderada actual.
- **Explicador y agentes LLM:** opcionalmente, un campo de deliberación por agente. Es un cambio de tipos: actualizar `docs/CONTRATOS.md` y los mocks en el mismo commit.
- **UI:** opcionalmente, mostrar la deliberación por zona.
