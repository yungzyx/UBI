> **Cómo trabaja el equipo:** todo el equipo trabaja con Claude Code y sube los cambios **directo a `main`**, sin PR ni aprobaciones de otros agentes (no hay Big Boss ni captains que aprueben). Antes de empezar: `git pull --rebase`; antes de subir: `pnpm typecheck && pnpm test`, luego commit chico y `git push`. El CI corre en cada push a `main`: si queda rojo, arreglarlo es lo primero. Los contratos entre módulos están en [docs/CONTRATOS.md](docs/CONTRATOS.md) y los tipos compartidos en `src/lib/types.ts`: se pueden cambiar, pero en el mismo commit hay que actualizar `docs/CONTRATOS.md`, los mocks de `data/mock/` y todo lo que los use, y dejar los tests en verde.

# Contexto de proyecto — «UBI» · Hack Infra Futuro 2026 · Track «Sociedad, Ciudades y Territorio» (CCHC)

Archivo de instrucciones para cualquier LLM o agente de código (Claude Code, Cursor, ChatGPT, etc.). Úsalo como `CLAUDE.md` / `AGENTS.md` o pégalo al inicio de la conversación. Horarios en **hora de Santiago (UTC-3)**. Todo lo no confirmado está marcado **[POR CONFIRMAR]**: no lo asumas, pregúntalo o verifícalo.

---

## 0. Instrucciones para el LLM (leer primero)

1. Tu rol: ser el compañero técnico del equipo para construir **UBI** en ~19 h y ganar el track. Prioridad absoluta: **un demo que funcione de punta a punta con datos reales**, por sobre cualquier feature.
2. Antes de escribir código de producto, confirma con el equipo los puntos marcados **[POR CONFIRMAR]** de la sección 3.
3. Cada decisión de alcance se evalúa contra la rúbrica (sección 2). Si algo no suma puntos ni sostiene el demo, va fuera de alcance.
4. **El código calcula, el modelo explica.** Puntajes, distancias, conteos, superficies y filtros normativos se calculan con código determinista y testeado. El LLM solo interpreta los objetivos del usuario y redacta la explicación a partir de los resultados del código.
5. **Toda afirmación al usuario cita su fuente** (dataset, norma o artículo, y fecha). Nunca inventes normas, cifras, locales ni datos de la comuna. Si un dato es de ejemplo, se marca como «dato de ejemplo».
6. Si la normativa es ambigua, la respuesta lo dice y deriva a la fuente oficial o a la DOM (Dirección de Obras Municipales); no afirmes lo que no sabes.
7. Trabaja en tareas chicas y concretas (un endpoint, una capa de mapa, un evaluador), nunca en «arma la app».
8. Después de las 03:00 del domingo no se agregan features: solo se pule y se arregla.

---

## 1. El desafío del track

> **La información con que se planifican las ciudades está dispersa y es ilegible. Construye software que la ordene y la haga entendible.**

Ejes del brief que ataca UBI: **Normativa urbana** (¿está permitido mi giro aquí?), **Datos desconectados** (INE, SII, PRC, municipios y mercado que no se hablan) y **Entender y decidir** (una decisión concreta: dónde instalar una empresa).

---

## 2. Rúbrica oficial (todo se mide contra esto)

| Peso | Criterio | Cómo gana puntos UBI |
| --- | --- | --- |
| **35%** | **Impacto** | Usuario concreto (una pyme real), dolor claro (elegir mal un local es la inversión más cara y riesgosa), antes y después visible. |
| **25%** | **Creatividad** | Las herramientas de geomarketing existentes cruzan demografía y competencia; **ninguna verifica si el Plan Regulador permite el giro en ese lugar**. Esa capa normativa es el diferenciador y va al centro del pitch. |
| **25%** | **Funcionalidad** | Flujo completo en vivo: objetivo hablado o escrito → análisis → ranking en mapa → explicación con fuentes → locales disponibles. Sin pasos simulados en el camino principal. Plan B ensayado. |
| **15%** | **Complejidad técnica** | Cruce real de 3 o más fuentes, cálculos espaciales propios, filtro normativo desde el PRC, motor de puntaje ponderado. No es «un chat sobre un PDF». |

Impacto + Funcionalidad = 60%: un flujo terminado le gana a una visión grande a medias.

---

## 3. Proyecto elegido

- **Nombre:** UBI.
- **En una frase:** una plataforma donde cualquier empresa, desde un almacén hasta una cadena, describe lo que quiere lograr y un sistema de agentes le recomienda el mejor lugar para instalarse, explica con datos reales por qué y la conecta con locales disponibles donde su giro está permitido.
- **Usuario del demo:** el dueño de una pyme que quiere abrir un local en la comuna del demo. Giro del demo: **[POR CONFIRMAR]** (sugerencias: cafetería, panadería o jardín infantil; elegir uno cuyo uso de suelo esté claramente definido en el PRC).
- **Problema:** la información para elegir dónde instalarse existe, pero está repartida entre el Censo, el SII, los planes reguladores, los municipios y el mercado inmobiliario. Una pyme no puede cruzarla y decide a ciegas, arriesgando su inversión o arrendando un local donde su giro ni siquiera está permitido.
- **Solución:** el usuario cuenta sus objetivos por chat o por voz; agentes especializados evalúan cada zona candidata; el motor entrega un ranking de ubicaciones con el porqué de cada una y sus fuentes, y muestra los locales disponibles en esas zonas.
- **Propuesta de valor:**
  - Micro: decidir con la misma información que hoy solo tienen las grandes cadenas, sin pagar una consultora.
  - Pyme: reducir el riesgo de equivocarse en la inversión más cara del negocio.
  - Grande: evaluar decenas de ubicaciones en minutos, con criterios explícitos y auditables.
  - Propietarios y corredores: arrendar más rápido a empresas cuyo giro ya fue verificado como compatible con el local.
- **Comuna del demo:** **[POR CONFIRMAR]** (UNA comuna; criterios: PRC vigente publicado y legible, buena cobertura en OSM, mezcla de zonas residenciales y comerciales).
- **Marketplace:** definido en la sección 5.
- **Qué queda fuera del demo:** pagos reales (solo modo de prueba), los tres tamaños de empresa a la vez, más de una comuna, más de un giro, cuentas de usuario, publicación de avisos por parte de propietarios (los avisos del demo se precargan).

---

## 4. Cómo funciona (arquitectura)

```
Usuario (chat o voz)
   │
   ▼
[1] Agente Intérprete (LLM)
    Convierte los objetivos en un PERFIL estructurado (JSON):
    giro, público objetivo, presupuesto, prioridades y sus pesos.
   │
   ▼
[2] Evaluadores (código determinista; cada uno es una función testeada)
    Cada uno puntúa cada zona candidata de 0 a 100 y devuelve evidencia + fuente.
   │
   ├── Normativa     → FILTRO DURO: ¿el PRC permite este uso en esta zona? Si no, la zona se descarta con la razón y el artículo.
   ├── Demanda       → ¿vive o circula aquí el público objetivo? (INE)
   ├── Competencia   → ¿cuántos negocios similares hay a X metros? (OSM)
   ├── Costo         → avalúo o arriendo de referencia (SII / avisos)
   └── Accesibilidad → transporte público y vías cercanas (OSM)
   │
   ▼
[3] Motor de decisión (código)
    Puntaje final = suma ponderada según los pesos del perfil. Ranking de las 3 mejores zonas.
   │
   ▼
[4] Agente Explicador (LLM)
    Redacta el «por qué» SOLO con la evidencia que entregaron los evaluadores, citando cada fuente.
    También explica por qué se descartó una zona que parecía buena.
   │
   ▼
[5] Marketplace (código)
    Muestra los locales disponibles dentro de las zonas recomendadas, ordenados por calce con el perfil,
    cada uno con su «Sello UBI» (compatibilidad normativa con el giro). Botón «Reservar visita» → pago de reserva.
```

### Departamentos de agentes, vector por zona y consenso (flujo clave)

Detalle y justificación en [docs/decisiones/agentes-departamentos-vector.md](docs/decisiones/agentes-departamentos-vector.md).

- **Cada evaluador es el «departamento» de su factor** (Demanda, Competencia, Costo, Accesibilidad): calcula con código un valor de 0 a 100 por zona, con `evidencia` y `Fuente`.
- **Vector por zona:** `ZonaRankeada.puntajes` (`src/lib/types.ts`) guarda el valor de cada departamento. No hace falta un tipo nuevo.
- **Normativa no entra al vector: es un veto.** Si el PRC prohíbe el giro, la zona se descarta (`ZonaDescartada`, con `puntajeSinFiltro` para el momento whoa).
- **El consenso es el motor:** `puntajeFinal` = pesos del Perfil · vector. Ranking determinista y testeado → top-fit.
- **Deliberación (LLM) solo sobre la shortlist (top 5 a 8):** cada departamento habla en su voz, con su evidencia, a favor y en contra de cada candidata, y un moderador resume por qué gana la #1. **Opción A, vigente: la deliberación no cambia ningún número.** La opción B (ajuste acotado de ±15% con fuente) rompe la regla 4: no la implementes salvo que el equipo lo pida explícitamente.
- **Nunca** un debate libre entre LLMs decide el ranking ni el valor de un departamento: no es reproducible, no es comparable entre zonas y no escala a todas las zonas.
- Frase del pitch: «Los números los calcula el código; los agentes los defienden, los cuestionan y te los explican.»

**Unidad de análisis:** manzanas del INE o una grilla de hexágonos sobre la comuna. Elegir lo que permita cruzar los datos más rápido.

**Dimensiones a futuro (pitch, no demo):** entorno social, seguridad, institucional (plazos de patente y permisos municipales), riesgo (zonas de riesgo del PRC).

---

## 5. Marketplace (definición)

UBI es un mercado de dos lados que conecta a **empresas que buscan dónde instalarse** con **quienes ofrecen espacios para instalarse**.

| Lado | Quién es | Qué aporta | Qué obtiene |
| --- | --- | --- | --- |
| **Demanda** | Empresas micro, pyme y grandes que buscan local o terreno. | Sus objetivos: giro, público, presupuesto y prioridades. | La mejor ubicación explicada con datos, y locales concretos donde su giro está permitido. |
| **Oferta** | Propietarios y corredores con locales comerciales, oficinas o terrenos disponibles. | Avisos: dirección, superficie, precio de arriendo o venta, uso actual y fotos. | Clientes calificados que ya llegan sabiendo que el local les sirve, y un «Sello UBI» que hace más atractivo su aviso. |

### El «Sello UBI»
Cada aviso se cruza automáticamente con el Plan Regulador y queda etiquetado con **los giros permitidos en esa ubicación**. Para la empresa, elimina el riesgo de arrendar donde no podrá obtener su patente. Para el propietario, es un argumento de venta. El sello siempre indica su fuente y que la confirmación final corresponde a la DOM.

### Flujo de cierre
1. La empresa acepta una zona recomendada.
2. Ve los locales disponibles en esa zona, ordenados por calce con su perfil.
3. Elige un local y presiona **«Reservar visita»**.
4. Paga una **reserva de visita**, un monto fijo bajo que confirma interés real ante el propietario y se descuenta si se concreta el arriendo.
5. El propietario o corredor recibe el contacto y el informe de UBI sobre ese local.

### Modelo de ingresos (para el pitch)
- **Comisión por cierre**, pagada por el propietario o corredor cuando se concreta el arriendo o la venta (porcentaje por definir).
- **Plan para empresas grandes**: evaluación de muchas ubicaciones a la vez, con informes exportables.
- **Avisos destacados** para propietarios y corredores.

### Qué se construye en el demo
- **Avisos:** un set precargado de 10 a 20 locales en la comuna del demo, con direcciones de predios reales. Precios y fotos marcados como **«dato de ejemplo»**. No se scrapean portales inmobiliarios (riesgo legal y de términos de uso).
- **Sello UBI:** real, calculado con el mismo filtro normativo del evaluador.
- **Reserva y pago:** pasarela en **modo de prueba (sandbox)**, marcada como tal en pantalla. Elegir la que tenga el sandbox más rápido de integrar (por ejemplo Mercado Pago, Flow o Webpay de Transbank). Solo se integra después de que el flujo principal esté terminado y ensayado.

---

## 6. Fuentes de datos (verificar acceso en la Fase 0, antes de depender de ellas)

| Dimensión | Fuente | Acceso |
| --- | --- | --- |
| Normativa | Plan Regulador Comunal (ordenanza y planos) de la comuna | Sitio municipal / MINVU; PDF o shapefile. Firecrawl para scrapear. |
| Normativa general | LGUC y OGUC (Ley Chile, BCN) | Croma (API/MCP) |
| Demanda | Censo INE por manzana | Descarga INE |
| Costo | Avalúos y destino de predios (SII Mapas) | Croma |
| Competencia y accesibilidad | OpenStreetMap | Overpass API (precargar, no consultar en vivo durante el demo) |
| Avisos del marketplace | Set propio precargado (direcciones reales del SII, precios de ejemplo) | Archivo JSON/GeoJSON del repo |
| Voz | ElevenLabs (transcripción y voz) | API |

Herramientas de sponsors:
- **Croma:** REST `https://api.croma.run/...` y MCP `https://api.croma.run/mcp`, con `Authorization: Bearer $CROMA_API_KEY`. Docs: https://docs.usecroma.com/es/introduction
- **Firecrawl:** https://docs.firecrawl.dev/introduction (5.000 créditos).
- **ElevenLabs:** https://elevenlabs.io/docs/overview/intro

**Regla:** todos los datos de la comuna del demo se precargan en archivos o en una base local. El demo no depende de descargas en vivo.

---

## 7. Stack recomendado

- **TypeScript full-stack con Next.js, deploy en Vercel** (salvo que el equipo elija otro).
- Mapa: **MapLibre GL** con tiles de OpenStreetMap. Geodatos en **GeoJSON**; cálculos espaciales con **Turf.js**.
- Animación (UI/UX): **Motion** para microinteracciones (tarjetas de deliberación, radar del vector, transiciones) y **GSAP** para secuencias coreografiadas (el veto del PRC que apaga en rojo la zona ganadora). Anime.js solo para algo SVG puntual. Respetar `prefers-reduced-motion`; el demo debe funcionar sin animaciones.
- Datos: **SQLite** o archivos GeoJSON precargados.
- LLM: solo para [1] Intérprete y [4] Explicador. Salida del Intérprete validada contra un esquema JSON.
- Voz: ElevenLabs para transcribir la entrada; el chat escrito es el plan B.
- Pagos: SDK de la pasarela elegida, solo en modo de prueba.

`.env.example` (copiar a `.env`, nunca commitear):

```
CROMA_API_KEY=
FIRECRAWL_API_KEY=
ELEVENLABS_API_KEY=
LLM_API_KEY=
PAYMENT_SANDBOX_KEY=
```

---

## 8. Guion del demo (2–3 min)

1. **El dolor (20 s):** «Una pyme que se equivoca de local pierde su inversión. Y a veces arrienda donde su giro ni siquiera está permitido.»
2. **La entrada (20 s):** el usuario dice por voz: «Quiero abrir una [giro] para familias jóvenes, con un arriendo de hasta X.» En pantalla aparece el perfil interpretado.
3. **El análisis (30 s):** el mapa de la comuna se colorea por puntaje; aparecen las 3 mejores zonas.
4. **El porqué (40 s):** clic en la #1 → explicación con fuentes por dimensión. Luego, una zona que parecía buena aparece **descartada por el PRC**, con el artículo citado. *Este es el momento whoa.*
5. **El cierre (30 s):** «Ver locales disponibles» → avisos en la zona recomendada con el **Sello UBI** → «Reservar visita» → pago en modo de prueba confirmado. Si el pago no alcanzó a integrarse, se muestra la pantalla de reserva y una diapositiva del modelo de ingresos.

---

## 9. Tiempo y fases

Build: **sábado 17:30 → domingo 13:00**. Entrega **domingo 13:00**. Jurado 13:45–15:45, finales 16:15–17:00.

**Regla de oro:** si un checkpoint no se cumple, se corta alcance, nunca el camino del demo.

| Fase | Horario | Qué hacer | Checkpoint |
| --- | --- | --- | --- |
| 0. Alcance | Sáb 17:30–18:30 | Confirmar comuna y giro. Verificar que PRC, INE y OSM de la comuna se pueden bajar. | Puntos [POR CONFIRMAR] resueltos; fuentes verificadas. |
| 1. Datos y setup | Sáb 18:30–21:00 | Repo, app corriendo, datos de la comuna cargados, tabla de usos permitidos del PRC escrita y verificada a mano, set de avisos precargado. | Mapa con datos reales y una consulta real funcionando. |
| 2. Núcleo | Sáb 21:00 – Dom 02:00 | Intérprete → evaluadores (primero Normativa y Demanda) → motor de puntaje → Explicador → avisos con Sello UBI. | ~02:00 el flujo se recorre de punta a punta, aunque esté feo. Si no, cortar dimensiones. |
| 3. Integración y UX | Dom 02:00–08:00 | Voz, pago en modo de prueba, pulido de la explicación y del mapa, 2–3 casos preparados. Sin features nuevas después de las 03:00. | El demo funciona con los casos preparados. |
| 4. Freeze | Dom 08:00–10:00 | Ensayar de punta a punta. Freeze 09:00–10:00. Grabar video de respaldo. | Solo se arreglan roturas. |
| 5. Pitch y entrega | Dom 10:00–13:00 | Guion, diapositivas (problema, usuario, valor, marketplace y modelo de ingresos), deploy estable. | Entregado antes de las 13:00. |

**Orden de corte si falta tiempo:** primero se va el pago (queda la pantalla de reserva), luego la voz (queda el chat), luego Accesibilidad, luego Costo. **Normativa, Demanda y el Sello UBI nunca se cortan**: son el diferenciador y el impacto.

---

## 10. Reglas de trabajo

- Un solo repo, un módulo por persona. División: **[POR CONFIRMAR]**. Sugerencia: datos y evaluadores / motor y agentes LLM / mapa, marketplace y UX / pitch, voz y pagos.
- Tests solo para la lógica crítica: filtro normativo (y Sello UBI), cálculos de cada evaluador y motor de puntaje.
- Cada evaluador devuelve `{ zona, puntaje, evidencia, fuente }`. El Explicador no puede usar nada que no venga en `evidencia`.
- Todo dato de ejemplo (precios, fotos y propietarios de los avisos) se marca como «dato de ejemplo» en pantalla.

### Definición de terminado
1. El camino feliz se muestra en la mesa en menos de 3 minutos, sin pasos ocultos.
2. Usa datos reales de una comuna, con fuentes visibles en la explicación.
3. Termina en una recomendación entendible que ayuda a decidir dónde instalarse, y en locales concretos donde el giro está permitido.
4. Hay respaldo ensayado (datos cacheados, chat si falla la voz, video) por si algo cae.
5. El repo corre con el README y el `.env.example`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
