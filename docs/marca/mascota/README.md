# Ubi, la mascota de UBI

Registro de diseño (dom 2026-12-06, ~09:30). Hecho con Claude Code y créditos de Higgsfield, a pedido del equipo.

![Los 8 estados sobre fondo oscuro y claro](estados.jpg)

## Concepto

**Ubi es una manzana cúbica.** Juega con las dos manzanas de UBI: la fruta y la **manzana del plano** (la cuadra, que es la unidad de análisis del motor). Por eso es un cubito.

- **Rojo `#dc2626`**: el rojo del pin del logo (`ubi-icono.svg`).
- **Hoja azul `#1d4ed8`**: el `--acento` de la UI. **Pies y tallo navy**: la `--tinta`.
- **Estilo *cubie***: juguete de vinilo, minimalista, con una cara de dos puntos y una sonrisa, para que se lea bien a 68-88 px.

### Exploración
1. **Manzana-pin** (descartada): manzana redonda que termina en la punta de un pin. El equipo la encontró poco minimalista y pidió un estilo *cubie*. → [`exploracion/1-manzana-pin-descartada.jpg`](exploracion/1-manzana-pin-descartada.jpg)
2. **Manzana cúbica** (elegida, variante abajo a la derecha): de frente, con bracitos, cara grande. → [`exploracion/2-cubie-variantes.jpg`](exploracion/2-cubie-variantes.jpg)

## Estados

| Archivo | Cuándo aparece |
| --- | --- |
| `reposo` | Sin nada que hacer. Respira y parpadea cada 2,5-6 s (a veces dos veces seguidas) |
| `parpadeo` | Fotograma del parpadeo: el reposo con los ojos cerrados, editado sobre la misma imagen para que calce píxel a píxel |
| `saludo` | Al abrir la página y al despertar |
| `pensando` | Mientras UBI analiza. Se balancea y va contando qué hace |
| `celebrando` | Cuando llega un resultado y cuando lo tocan |
| `curioso` | Cuando UBI pregunta (falta contexto, otra comuna, varios negocios) |
| `ups` | Error, rechazo del Guardián, o si lo tocan 5 veces en 2,5 s («¡Me mareo!») |
| `durmiendo` | 45 s sin actividad. Despierta con cualquier gesto |

En la app: `public/mascota/*.webp` (320 × 320, ~12 KB c/u, mismo encuadre). Fuentes con transparencia a 744 × 744 en [`fuentes/`](fuentes/).

## Comportamiento (código)

- `src/components/mascota/animo.ts`: qué cara poner según el estado de la app y qué frases dice. Lógica pura, testeada en `tests/ui/mascota.test.ts`.
- `src/components/mascota/Mascota.tsx` + `Mascota.module.css`: respira, parpadea, inclina el cuerpo hacia el cursor, salta al tocarlo (squash & stretch), se duerme, y el globo de diálogo de vidrio. Sin dependencias nuevas: CSS y React.
- **Dónde vive:** en un dock propio abajo del riel izquierdo (`--dock-mascota: 100px` en `PantallaPrincipal.module.css`, el riel se acorta y hace scroll). Así nunca tapa la tarjeta de comparación, la leyenda, la barra de etapas ni el marketplace, y el globo sale hacia el mapa. En pantallas de menos de 1100 px queda fija abajo a la derecha (68 px).
- **Regla 3 de AGENTS.md:** Ubi **nunca dice cifras, zonas ni normas**; solo acompaña. Un test falla si una frase trae dígitos.
- **`prefers-reduced-motion`:** sin animaciones; solo cambia de cara.

### Camina por el mapa (dom ~10:05)

![Ubi junto a la medalla de oro y, tras elegir la de plata, junto a ella en la vista 3D](paseo.jpg)

- **A la zona elegida:** con un resultado, Ubi sale del dock y camina hasta la zona elegida del top (la #1 al llegar el resultado; otra al tocar su medalla o su fila). Se para a la izquierda de la medalla y dice algo según la medalla (oro, plata, bronce), sin cifras.
- **Pegado al mapa:** desde el dock camina en pantalla, más rápido cuanto más lejos, para alcanzar la primera medalla aunque la cámara vuele. Al llegar queda pegado a ella, así que si la cámara gira u orbita, Ubi se mueve con el mapa. Sobre el mapa se ve al 80% y su globo sale hacia arriba.
- **De una medalla a otra camina por el suelo (dom ~10:35):** al cambiar de zona recorre el tramo entre las dos en coordenadas del mapa (`interpolar` + `suavizar`, de 2,2 a 3,6 s según la distancia real, `duracionTramoMs`), así se le ve cruzar las calles de A a B aunque la cámara vuele hacia la nueva zona. Mira siempre hacia la medalla de destino.
- **A su manera:** si nadie toca nada durante 14 s, pasea a la siguiente zona del top y la mira con curiosidad. Elegir una zona corta el paseo.
- **Vuelve a casa** mientras UBI analiza, al reiniciar y con el marketplace abierto.
- **Límites:** nunca se sale del espacio libre entre los rieles. Sobre el mapa queda bajo la tarjeta de comparación y la barra de etapas (z 5), así nunca les tapa un botón.
- **Código:** `paseo.ts` (paradas = top elegible, paso, límites y frases; testeado) y `usePaseo.ts` (bucle con `requestAnimationFrame` que escribe `translate` y `data-caminando` / `data-dir` / `data-en-mapa`, sin re-render). `MapaZonas` entrega su instancia con la prop `onMapa`.
- Solo en pantalla ancha (más de 1100 px) y sin `prefers-reduced-motion`. En otro caso, Ubi se queda en su dock.

## Cómo se generó (Higgsfield)

| Paso | Modelo | Job | Costo |
| --- | --- | --- | --- |
| Concepto manzana-pin (4 variantes) | Nano Banana 2.1, 1k | `7e94f353…`, `daf9cfc2…`, `8e9634c7…`, `dd163a08…` | 6 créditos |
| Concepto *cubie* (4 variantes) | Nano Banana 2.1, 1k | `44e6b6bb…`, `d1199773…`, `be61a5e9…`, **`020a0fca-bcbe-4384-b1fa-e5301deef456`** (elegida) | 6 créditos |
| Estados con la elegida como referencia | Nano Banana 2.1, 1k | saludo `a5667560…`, pensando `7f767cbd…`, celebrando `82168ccb…`, curioso `9544072e…`, ups `0ff73323…`, durmiendo `6a28e410…` | ~1,5 c/u |
| Parpadeo (edición de la elegida) | Seedream 5.5, 2k | `c41767d9…` | 1,5 créditos |
| **Total** | | | **22,5 créditos** |

Fondo quitado en local (relleno desde el borde de los píxeles blancos y grises, borde suavizado) y encuadre común para que no salte al cambiar de cara. La sombra se dibuja con CSS para que se achique cuando salta.

**Prompt base (*cubie*):**
> Original minimalist cute cube mascot, 'cubie' style designer toy, full body, front three-quarter view, centered on a plain pure white background. The body is a single small soft rounded cube with generously rounded edges, solid cherry red (#dc2626), smooth matte vinyl material with very subtle soft shading. Minimal face on the front side: two small simple dark navy oval dot eyes and a tiny curved smile, two faint pink blush dots. On top, one tiny royal blue leaf (#1d4ed8) on a very short navy stem. Two tiny stubby navy feet, no arms or only tiny nub arms. Extremely simple geometry, few details, clean flat-ish 3D render, soft studio light, faint contact shadow. Kawaii, calm, friendly, readable as an icon at small size. No text, no logo, no props.

**Prompt de cada estado** (con la elegida como `image_references`):
> The exact same red cube mascot from the reference image (same shape, color, material, blue leaf, navy feet, minimal face style), front view, centered, plain pure white background. Pose: *‹pose›*. Keep the same minimal style, same render, no text, no props.

Poses: saludar con el bracito derecho y ojos felices en arco · pensar mirando hacia arriba con un bracito en la «barbilla» · celebrar saltando con los bracitos arriba · dormir sentado con los ojos en curva y la hoja caída · curioso, inclinado, ojos grandes y boca en «o» · «ups» con cejas preocupadas y la hoja caída.

**Parpadeo (Seedream, edición):**
> Edit the image: change only the two eyes so they are gently closed, drawn as two short horizontal slightly curved dark navy lines in exactly the same positions. Keep everything else exactly unchanged.

Para regenerar un estado, usar el mismo prompt con el job `020a0fca-bcbe-4384-b1fa-e5301deef456` como referencia, y repetir el recorte con el mismo encuadre (`crop(140, 150, 884, 894)` sobre 1024 × 1024).
