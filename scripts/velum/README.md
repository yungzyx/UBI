# UBI × Velum · Reproducción de llamadas a Inkling 2 Mini

**Usa la carpeta completa `scripts/velum/`.** El [script TypeScript](./ubi-repro-inkling.ts) contiene la configuración, las llamadas y las métricas. Necesita los cinco archivos de [`payloads/`](./payloads/) a su lado. No requiere instalar paquetes.

Las entradas del caso público [restaurante-oficinas](../../data/demo-cache/restaurante-oficinas.json) se reconstruyeron con los agentes de [a0afc1c](https://github.com/yungzyx/UBI/tree/a0afc1c313ff3bac6a41f5c467ddc334f11b0bd9/src/lib/agentes) del 6 de diciembre de 2026. Los tiempos y tokens de ejecuciones nuevas se miden por separado de las pruebas originales.

Cada JSON contiene el prompt de sistema en fragmentos legibles (`system`) y los datos de entrada como objeto (`user`). El script une los fragmentos sin separador y serializa el objeto antes de enviar la solicitud. Los espacios y saltos de línea originales van incluidos en los fragmentos.

## Mostrar sin conexión

Con [Node.js 24.2 o posterior](https://nodejs.org/docs/latest-v24.x/api/esm.html#importmetamain), desde la carpeta que contiene el archivo:

```sh
node ubi-repro-inkling.ts --dry-run --include-tramites
node ubi-repro-inkling.ts --inspect deliberacion
```

Sin `--live` nunca se envía una solicitud. La primera orden muestra tamaños y configuración. La segunda imprime exactamente el cuerpo del primer intento, sin cabeceras. También acepta `guardian`, `interprete`, `explicador` y `tramites`.

## Qué se envía

El [cliente original](../../src/lib/agentes/llm.ts) hacía POST a `https://inkling.velum.sh/v1/chat/completions` sin especificar `stream`. La aplicación recibía cada JSON completo. El [análisis](../../src/lib/agentes/analizar.ts) podía mostrar el ranking antes de terminar los textos.

| Tanda | Agente | Bytes del cuerpo inicial | max_tokens | Temperatura | reasoning_effort | Timeout por intento |
|---|---|---:|---:|---:|---|---:|
| 1 | [Intérprete](payloads/interpreter.json) | 17447 | 4096 | 0 | omitido | 30 s |
| 1 | [Guardián](payloads/guardian.json) | 4237 | 1024 | 0 | low | 8 s |
| 2 | [Deliberación](payloads/deliberation.json) | 20611 | 8192 | 0 | low | 45 s |
| 2 | [Explicador](payloads/explainer.json) | 18852 | 8192 | 0,2 | low | 45 s |
| Opcional | [Trámites](payloads/permits.json) | 13520 | 8192 | 0 | low | 45 s |

Los tamaños salen del modo local. `max_tokens` es el límite configurado. Cada tanda ejecuta sus llamadas en paralelo. La segunda usa el perfil y las zonas guardadas aunque falle la primera. Trámites se añade al final para la primera zona, sin aviso. En UBI se solicita aparte. Quedan fuera la interfaz, el cálculo geográfico, las cachés de UBI, las decisiones de bloqueo y las plantillas. Repetir exactamente el mismo cuerpo puede favorecer la caché del proveedor.

## Medir con un servicio autorizado

Configura `LLM_BASE_URL` con la URL HTTPS vigente que confirme el proveedor, incluida la ruta base (por ejemplo, `/v1`). Inyecta `LLM_API_KEY` desde tu entorno seguro. El script no carga archivos de entorno ni elige un servidor predeterminado. Cada ejecución con `--live` consume recursos y puede tener costo.

```sh
node ubi-repro-inkling.ts --live > corrida.ndjson
node ubi-repro-inkling.ts --live --include-tramites --concurrency 3 > paralelo.ndjson
```

`--concurrency N` inicia de 1 a 10 búsquedas a la vez, sin pausas. Con 3 y Trámites se envían 15 solicitudes iniciales, hasta 24 contando reintentos. Es un escenario sintético. Para comparar solo Deliberación manteniendo el resto del cuerpo fijo:

```sh
node ubi-repro-inkling.ts --live --solo-deliberacion > bajo.ndjson
node ubi-repro-inkling.ts --live --solo-deliberacion --default-effort > omitido.ndjson
```

Alterna el orden, registra la carga del servidor y compara primeros intentos por separado de los reintentos. Omitir el campo delega el valor al proveedor. Esta variante conserva el prompt final de UBI, que pudo variar durante la hackathon.

## Leer los resultados

- Una línea JSON por intento, incluso si luego se recupera. Incluye hora UTC, duración hasta leer el cuerpo, estado HTTP, identificadores si los devuelve el servidor, causa de fin, caracteres visibles y tokens reportados. Una línea final por corrida resume las tandas y el total de pared en ms. No sumes tiempos de llamadas simultáneas ni interpretes la duración completa como tiempo al primer token.
- `null` indica una métrica ausente. `reasoning_tokens` es un desglose de `completion_tokens`. No lo vuelvas a sumar. El programa omite claves, prompts y respuestas en los registros de red. Revisa los identificadores antes de compartirlos.
- Deliberación, Explicador y Trámites repiten una vez si hay texto con JSON inválido o con la estructura equivocada. Texto vacío, error HTTP, red y timeout terminan ese llamado. El código de salida es 1 si algún agente acaba con error. La comprobación de estructura es parcial y no evalúa el contenido, la normativa ni las fuentes.
- [La prueba de correspondencia](../../tests/agentes/repro-inkling.test.ts) compara las cinco entradas con los agentes reales usando un cliente local. Desde la raíz del repo, ejecuta `pnpm exec vitest run tests/agentes/repro-inkling.test.ts`.
