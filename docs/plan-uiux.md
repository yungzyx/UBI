# Plan de mejora UI/UX de UBI

**Diseño de referencia:** https://claude.ai/artifact/LcevwyNDR4LfNCdhSjPqwH (dos pantallas: «Inicio» y «Resultado · zona #1 y veto», con cifras reales del caso `restaurante-metro`). Ante una duda de estilo, manda ese diseño.

Auditoría del dom 06-12 a las 02:40 sobre `main` (`a25d12d`), con el skill `high-end-visual-design`. Reemplaza la versión anterior, hecha con `ui-ux-pro-max`. La app se midió en 1280×800 con el caso `restaurante-metro` y la zona #1 abierta. Este plan lo ejecuta otra sesión.

**Estado (dom 06-12, 03:10):** ✅ Lote 1 completo (T1 `603731c`, T2 `eb76efd`, T4 `0ac8263`, T3 `01b2507`, T6 `b9aa251`, T5 + A6 `2914b57`). ✅ A3, A4, A5 (`0f0048a`). ✅ Lote 2: V1 Geist (`afcace0`), V2 íconos (`e1278c4`), V4 + presión con `motion` y `@gsap/react` (`1047b86`), V3 islas y píldoras solo con CSS (`562f71b`). ✅ L1 con vidrio (`cef74d0`): el mapa a pantalla completa y dos rieles de vidrio encima; su ancho está en `--riel-izq` y `--riel-der` (`PantallaPrincipal.module.css`), y de ahí toman su posición los avisos del mapa, el veto, los locales, los controles y `margenEncuadre` en `MapaZonas.tsx`. Bajo 1100 px todo se apila. Tokens de vidrio en `globals.css`: `--vidrio`, `--vidrio-denso`, `--desenfoque`, `--vidrio-sombra`, `--hoja` y `--linea`. Pendiente: reemplazar los colores escritos a mano por tokens (parte de V1), A7 (otras resoluciones; a 800 px de alto el perfil hace scroll dentro del riel izquierdo), L2 y L3. Por decidir: las justificaciones de los factores se ven solo con un clic y el paso 2 del guion las pide visibles; en el plan B actual, Barros Borgoño «habría quedado #6».

## Reglas para quien ejecuta

- Manda `AGENTS.md`. Ningún cambio toca números, orden, fuentes ni textos normativos: solo cómo se ven y cuánto se muestra de entrada.
- **Regla 3 de AGENTS.md:** toda cifra visible lleva su fuente. Al plegar texto, cada cifra que quede a la vista conserva una etiqueta corta de fuente («Censo 2024», «OSM», «SII 2022»), y la cita completa queda a un clic.
- Una tarea por commit. Antes de subir: `./node_modules/.bin/tsc --noEmit -p . --incremental false && npx -y pnpm@12.11.2 test`. `tests/ui/deliberacion.test.ts` tiene que seguir pasando: si cambia el markup, se ajusta el test, no se borra.
- Next.js es una versión nueva: antes de usar `next/font`, leer `node_modules/next/dist/docs/`.
- Todo funciona igual con `prefers-reduced-motion`: el demo no depende de ninguna animación.
- Freeze de features a las 08:00: los lotes 1 y 2 son pulido y pueden seguir después; el lote 3 (layout) solo entra si está listo y probado antes de las 11:30.
- Verificación: `UBI_PLAN_B=1 pnpm dev` (sirve los casos sin gastar LLM) y el script de medición del final.

## El problema principal: demasiado texto

| Zona de la pantalla | Palabras hoy | Meta | Qué pasa hoy |
| --- | --- | --- | --- |
| Panel derecho con la #1 abierta | **2.345** (9.507 px, unas 12 pantallas) | ≤ 350 a la vista, ≤ 2 pantallas | Todo está desplegado a la vez |
| «Evidencia y fuentes» | **1.298** | ≤ 90 (una fila por factor) | Cada evaluador vuelca toda su evidencia |
| «Los departamentos deliberan» | 519 | ≤ 120 | Cada tarjeta muestra el argumento completo |
| «Por qué esta zona» | 290 | ≤ 70 | Explicación más citas desplegadas |
| Columna izquierda (perfil) | 198 | ≤ 70 | Justificación de cada factor, frase de la normativa y el texto del usuario repetido |
| Bajo el mapa | 56 | ≤ 15 | Leyenda larga y «Fuente: motor de puntaje UBI…» |

El jurado no lee 2.000 palabras en 40 segundos. Hoy lo importante (la #1, el veto, quién está a favor y en contra) compite con párrafos que nadie va a leer en vivo.

**Reglas de la dieta de texto** (valen para todo el plan):
1. **Una pregunta por vista.** Sin selección: «¿dónde?» (mapa y top 3). Con zona: «¿por qué esta?». Con avisos: «¿qué local?».
2. **Primero la cifra, después la frase.** Un número grande con su etiqueta y su fuente le gana a una oración que lo contiene.
3. **Divulgación progresiva:** lo que explica una cifra se pliega en un «Ver detalle» bajo esa misma cifra. Nunca se borra.
4. **Nada se dice dos veces.** El texto del usuario ya está en el campo; el perfil no lo repite. La regla «la normativa es un filtro» se explica una vez, con un ícono de información.
5. **Microcopy de 2 a 6 palabras** en etiquetas y botones. Las instrucciones largas pasan a un tooltip o desaparecen.

## Dirección visual

El skill pide elegir un ambiente y un layout. Para UBI:

- **Ambiente: «Soft Structuralism».** Fondo claro casi blanco, tipografía grotesca firme, superficies que flotan con sombras ambientales muy difusas.
  - Se descarta «Ethereal Glass» (fondo negro): choca con los mosaicos claros de OpenStreetMap y pierde contraste en un proyector.
  - Se descarta «Editorial Luxury» (serif y crema): UBI es una herramienta de datos, no una revista.
- **Layout: el mapa como base y los paneles como islas flotantes**, una variante de la «Z-Axis Cascade» del skill sin rotaciones: es una herramienta de trabajo y los paneles tienen que leerse rectos. Detalle en el lote 3.

### Lenguaje visual

| Elemento | Hoy | Después |
| --- | --- | --- |
| Fuente | Inter declarada y sin cargar (el skill la prohíbe) | **Geist** para el texto y **Geist Mono** para cifras y puntajes (`tabular-nums`), con `next/font`. Nada de Inter, Roboto, Arial ni Helvetica |
| Fondo | `#eef1f5` | `#F6F7F9` con un velo de grano al 3 % en un pseudo-elemento fijo (`position: fixed; pointer-events: none`) |
| Bordes | `1px solid #e2e8f0` en todas las tarjetas | Sin bordes grises. Filo de luz `box-shadow: 0 0 0 1px rgb(15 23 42 / 0.06)` |
| Sombras | `0 4px 16px rgba(15,23,42,.06)` | Ambiental y difusa: `0 1px 1px rgb(15 23 42 / 0.04), 0 24px 48px -24px rgb(15 23 42 / 0.18)` |
| Radios | 10 a 12 px | Islas 28 px, tarjetas internas 20 px, botones en píldora |
| Contenedores grandes | Tarjeta plana | **Doble bisel** solo en las islas principales (entrada, perfil, panel de resultados, tarjeta del veto, panel de avisos): carcasa `rgb(15 23 42 / 0.03)` con 6 px de relleno y radio 28 px, y núcleo blanco con `inset 0 1px 0 rgb(255 255 255 / 0.8)` y radio `calc(28px - 6px)`. Las tarjetas pequeñas dentro de una isla no llevan doble bisel: duplicaría el ruido que queremos sacar |
| Botones principales | Rectángulo azul | Píldora con el ícono final en su propio círculo («botón en botón»): «Analizar zonas», «Ver locales disponibles», «Qué necesito para abrir aquí», «Reservar visita». En hover el círculo se mueve 2 px en diagonal y crece a 1,05; al presionar, el botón baja a 0,98 |
| Íconos | Glifos de texto (`✕ ⚠ ★ ▲ ▼ ●`) en 10 archivos | SVG de trazo fino (1,25 a 1,5 px), estilo Phosphor Light, en `src/components/ui/Icono.tsx`, con `aria-hidden` y `currentColor`. Sin dependencias nuevas: unos 12 íconos copiados como SVG en línea (Phosphor es MIT) |
| Títulos de sección | Mayúsculas grises chicas | Etiqueta en píldora encima («DELIBERACIÓN») y título corto de 17 a 20 px. La etiqueta mide 11 px como mínimo y nunca es la única señal |
| Movimiento | `ease` y transiciones sueltas | Una sola curva, `cubic-bezier(0.32, 0.72, 0, 1)`: 200 ms en hover, 500 a 700 ms en aparición. Solo `transform` y `opacity` |
| Aparición | Todo aparece de golpe | Las secciones del panel entran con subida y fundido (`translateY(16px)` y `opacity: 0` → reposo, 600 ms, escalonado 60 ms) vía `IntersectionObserver` sobre la columna, nunca con `scroll`. Sin `filter: blur` en contenido que se desplaza |
| Cabecera | Barra negra pegada arriba, de borde a borde (el skill la prohíbe) | Píldora flotante «UBI · Providencia» arriba a la izquierda, sobre el mapa. Gana 60 px de alto |
| Color | Sin cambios | Azul `--acento` para acciones, naranja `--seleccion` solo para la zona elegida, rojo solo para el veto, ámbar solo para «consultar con la DOM» |

**Lo que no se aplica del skill, y por qué:**
- Secciones con `py-24` a `py-40`: UBI es una app de una sola pantalla, sin secciones que desplazar. El aire sale de la dieta de texto, no del relleno.
- Desenfoque de fondo (`backdrop-filter`) solo en las islas fijas (cabecera y barra de acciones), nunca en la columna que se desplaza.
- Menú hamburguesa: UBI no tiene navegación.

## Lote 1: dieta de texto (prioridad alta, poco riesgo)

### T1. Evidencia: una fila por factor
- **Hoy:** 1.298 palabras.
- **Después:** una fila por factor elegido, con nombre, barra del percentil, la cifra principal y la etiqueta de su fuente. Toda la evidencia de ese evaluador queda en un `<details>` «Ver evidencia» bajo la fila.
- **Archivos:** `porque/EvidenciaEvaluador.tsx`, `PanelPorque.tsx`, `PanelPorque.module.css`.
- **Cifra principal por factor** (sale de la evidencia que ya existe, sin calcular nada nuevo): Demanda → personas a N m; Competencia → locales a N m; Atractores → lugares a N m; Costo → $/m²; Metro → metros a la estación; Buses → paraderos; Auto → distancia a la vía.
- **Verificar:** la sección muestra ≤ 90 palabras y cada fila tiene su fuente visible.

### T2. Deliberación en una línea por departamento
- **Hoy:** 519 palabras.
- **Después:** cada departamento muestra su ícono de postura, su nombre, su peso y la primera oración del argumento. «Leer argumento» despliega el resto y sus citas. El moderador queda completo, porque es el cierre.
- **Archivos:** `porque/Deliberacion.tsx`, `Deliberacion.module.css`.
- **Cómo:** cortar en la primera oración con código (`.split(/(?<=\.)\s/)`), sin tocar el texto del LLM. Si la primera oración pasa de 30 palabras, cortar en la palabra 30 con «…».
- **Opcional, solo si igual hay que regenerar el plan B:** pedirle a la Deliberación argumentos de 1 o 2 oraciones (`agentes/deliberacion.ts`).
- **Verificar:** ≤ 120 palabras a la vista; las posturas se leen de un vistazo.

### T3. «Por qué esta zona» sin citas desplegadas
- **Hoy:** 290 palabras.
- **Después:** la explicación (2 a 3 oraciones) y un chip «Fuentes · 3» que despliega `ListaFuentes`.
- **Archivos:** `PanelPorque.tsx`, `porque/ListaFuentes.tsx`.

### T4. Perfil compacto
- **Hoy:** 198 palabras en la columna izquierda.
- **Después:**
  - El giro en 2 líneas como máximo (`line-clamp`, el texto completo en `title`), más el chip «Plan Regulador: Restaurante».
  - Público, presupuesto y superficie como chips en una sola fila.
  - Cada factor muestra su nombre, una barra y el peso. La justificación aparece al pasar el cursor o al hacer clic, en un popover accesible con el teclado.
  - Se quitan el texto del usuario entre comillas (ya está en el campo) y el párrafo «La normativa no tiene peso…», que pasa a un ícono de información junto al título.
- **Archivos:** `perfil/PerfilInterpretado.tsx`, `PerfilInterpretado.module.css`.
- **Verificar:** ≤ 70 palabras a la vista y todo el perfil cabe sin desplazar a 800 px de alto.

### T5. Microcopy del mapa y del chat
- Leyenda en una sola línea: la escala de color y 3 símbolos (Top 3, Descartada, DOM).
- «Fuente: motor de puntaje UBI, suma ponderada…» pasa a un ícono de información en la leyenda.
- Se quita «Enter para enviar · Shift+Enter para salto de línea»: el atajo se ve en el `title` del botón.
- La guía del panel vacío baja de 3 oraciones a 3 pasos de 3 a 5 palabras: «Describe tu negocio», «Revisamos el Plan Regulador», «Te explicamos cada cifra».
- **Archivos:** `mapa/MapaZonas.tsx`, `chat/EntradaChat.tsx`, `PanelPorque.tsx`.

### T6. Ranking más liviano
- Las tres recomendadas: número grande en Geist Mono, nombre y puntaje.
- Las descartadas: filas de una línea con ícono, nombre en gris y «habría sacado N», sin rayado rojo en toda la tarjeta.
- La franja de impacto pasa de 5 bloques con frases a 5 cifras con etiquetas de 1 a 3 palabras («214 zonas», «38 descartadas», «91 a la DOM», «7 factores», «8 fuentes»).
- **Archivos:** `PanelPorque.tsx`, `FranjaImpacto.tsx` y sus CSS.

## Lote 2: lenguaje visual (prioridad media)

### V1. Fuentes, tokens y curva
- `src/app/layout.tsx` carga Geist y Geist Mono con `next/font` y expone `--fuente-texto` y `--fuente-cifras`.
- `globals.css` suma los tokens: fondo, filo de luz, sombra ambiental, radios, `--curva: cubic-bezier(0.32, 0.72, 0, 1)` y el velo de grano.
- Se reemplazan los cerca de 120 colores escritos a mano en `marketplace`, `BotonMicrofono`, `SecuenciaVeto`, `reserva` y `MapaZonas` por tokens.
- **Verificar:** en la pestaña de red se cargan los archivos de Geist; `grep -rn "Inter" src` no devuelve nada.

### V2. Íconos
- `src/components/ui/Icono.tsx` con: cerrar, prohibido, alerta, estrella, a favor, en contra, neutral, flecha hacia afuera, repetir, micrófono, información y ubicación.
- Se reemplazan los glifos en los 10 archivos, incluidos los ✕ del mapa.
- **Verificar:** `grep -rnE '[✕⚠★▲▼●]' src --include='*.tsx'` no devuelve íconos.

### V3. Islas con doble bisel y botones en píldora
- Un componente `ui/Isla.tsx` (carcasa y núcleo) para las 5 islas principales y un `ui/BotonPildora.tsx` con el ícono en su círculo.
- Hover, foco y presión con la curva única.
- **Verificar:** el foco del teclado se sigue viendo (`:focus-visible` con anillo naranja) y los objetivos táctiles miden 44 px o más.

### V4. Aparición de secciones
- `useAparicion()` con `IntersectionObserver` sobre la columna del panel. Con `prefers-reduced-motion`, todo aparece en su estado final.
- **No tocar** la pintura del mapa (`usePinturaFactores`) ni la secuencia del veto: ya están coreografiadas.

## Lote 3: layout con el mapa de base (riesgo mayor; solo si los lotes 1 y 2 están listos)

### L1. Mapa a pantalla completa con islas flotantes
- **Hoy:** tres columnas fijas de 300, 600 y 380 px y una barra negra arriba. El mapa ocupa el 47 % del ancho.
- **Después:**
  - El mapa ocupa toda la ventana (`min-height: 100dvh`).
  - A la izquierda, una isla de 340 px con la entrada y el perfil.
  - A la derecha, una isla de 400 px con los resultados.
  - Arriba a la izquierda, la píldora de marca.
  - Las islas quedan a 16 px de los bordes y se desplazan por dentro.
- **Encuadre:** MapLibre recibe `padding` lateral igual al ancho de cada isla, así el top 3 y el veto quedan en la franja libre del centro.
- **Archivos:** `PantallaPrincipal.tsx`, `PantallaPrincipal.module.css`, `mapa/MapaZonas.tsx` (padding del encuadre).
- **Bajo 1100 px:** las islas vuelven a apilarse en una sola columna a ancho completo, con 16 px de margen y el mapa a 60 vh.

### L2. Detalle de zona con cabecera y acciones fijas
- Al elegir una zona, la isla derecha muestra arriba una cabecera fija con el nombre, el puntaje y los puestos 1, 2 y 3 como botones, y la lleva al inicio.
- Abajo, una barra fija con «Ver locales disponibles» (principal) y «Qué necesito para abrir aquí» (secundario), con `backdrop-filter`.
- Orden del contenido: Por qué → Deliberación → Factores (radar y filas) → Evidencia.
- **Archivos:** `PanelPorque.tsx`, `PantallaPrincipal.tsx`.

### L3. Marketplace como hoja que sube
- El panel de avisos sube desde abajo sobre el mapa, como isla, con 2 columnas de tarjetas desde 560 px.
- La foto de ejemplo se limita a 140 px de alto, con su etiqueta «dato de ejemplo» visible.

## Del plan anterior, sigue vigente

- **A3. Casos de ejemplo** bajo el campo de texto (3 a 5 chips con los textos exactos de `CASOS_DEMO_TEXTOS`). Llenan el campo, no envían. No es un catálogo de giros (regla 8).
- **A4. Espera explicada:** esqueletos del ranking y 4 pasos fijos de lo que hace UBI, con «suele tardar entre 10 y 15 segundos». Sin pasos marcados como terminados: el servidor no informa avance y la rúbrica pide no simular pasos.
- **A5. Volver de la reserva sin perder el análisis:** el último resultado en `sessionStorage`, con `try/catch`. Si no cabe, todo sigue como hoy.
- **A6. Botón «Hablar» dentro de su tarjeta:** hoy se sale por la izquierda a 1280 px.
- **A7. Revisar en 1366×768, 1440×900, 1920×1080 y 375×812** al terminar cada lote.

## Orden sugerido

1. Lote 1: T1 → T2 → T4 → T3 → T6 → T5. Es lo que el usuario pidió y tiene el menor riesgo.
2. A6, A3, A5, A4.
3. Lote 2: V1 → V2 → V3 → V4.
4. Lote 3 (L1 → L2 → L3), solo si queda tiempo antes de las 11:30.

## Medición

Pegar en la consola con una zona del top seleccionada. La columna derecha es `main > *:nth-child(3)`; si el lote 3 cambia la estructura, ajustar el selector.

```js
(() => {
  const p = document.querySelectorAll("main > *")[2];
  const visibles = [...p.querySelectorAll("*")]
    .filter((e) => e.offsetParent && !e.closest("details:not([open]) > :not(summary)"))
    .flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent))
    .join(" ").split(/\s+/).filter(Boolean).length;
  return { palabrasVisibles: visibles, altoPx: p.scrollHeight };
})();
```

Medido hoy: 2.345 palabras y 9.507 px. Meta: ≤ 350 palabras y ≤ 1.600 px.

## Fuera de alcance

- Modo oscuro.
- Cambios de paleta más allá de los tokens descritos.
- Cualquier cambio en cifras, orden, fuentes o textos normativos.
- Cambiar los prompts de los agentes, salvo el opcional de T2.
