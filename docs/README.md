# Documentación de UBI

El contexto completo del proyecto está en [AGENTS.md](../AGENTS.md), que es la fuente de verdad. Aquí va el resto.

## Referencia

| Documento | Qué contiene |
| --- | --- |
| [CONTRATOS.md](CONTRATOS.md) | Tipos compartidos y forma de las APIs (`/api/analizar`, `/api/avisos`, `/api/tramites`…) |
| [FACTORES.md](FACTORES.md) | Los 36 factores del catálogo: qué mide cada uno, a quién le sirve y su fuente. Generado con `bun scripts/factores-md.ts` |
| [diagramas/flujo-consulta.png](diagramas/flujo-consulta.png) | Flujo de una consulta, del pedido al top 3 ([fuente en HTML](diagramas/flujo-consulta.html)) |
| [../data/README.md](../data/README.md) | Qué datos son reales y cuáles sintetizados |
| [../scripts/datos/README.md](../scripts/datos/README.md) | Cómo se descarga y construye cada dato |

## Decisiones de diseño

| Documento | Decisión |
| --- | --- |
| [decisiones/agentes-departamentos-vector.md](decisiones/agentes-departamentos-vector.md) | Cada factor es un «departamento» que calcula con código; el consenso es el motor |
| [decisiones/agentes-consenso.md](decisiones/agentes-consenso.md) | Por qué un debate libre entre LLMs no decide el ranking |

## Marca

| Documento | Qué contiene |
| --- | --- |
| [marca/mascota/README.md](marca/mascota/README.md) | Ubi, la mascota: diseño, estados y registro de las imágenes |

## Registro de trabajo del hackathon

Planes y especificaciones que se escribieron durante las 24 horas. Se conservan como historia; si contradicen a AGENTS.md, manda AGENTS.md.

- [plan-uiux.md](plan-uiux.md): auditoría y plan de mejora de la interfaz.
- [superpowers/specs/](superpowers/specs/) y [superpowers/plans/](superpowers/plans/): especificación y plan de los 29 factores nuevos, los parámetros estándar y el análisis en vivo con refinar y comparar.
