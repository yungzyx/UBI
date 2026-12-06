# Refinar, comparar y analizar en vivo (diseño corto)

Decidido con Diego, dom 6 dic 2026 ~03:15. Estado: **aprobado el enfoque B; falta aprobar este documento.**

## Por qué

- **Scope:** UBI tiene que responder «¿dónde pongo mi negocio?» para Santiago, no solo para una comuna. El equipo de datos está cargando 7 comunas (Providencia, Ñuñoa, Santiago, San Bernardo, Maipú, Las Condes y La Florida).
- **Conversación:** el usuario tiene que poder corregir o agregar información después de la primera respuesta («son 80 m²», «vendo alcohol», «yo quiero Providencia»). Si su preferencia cambia el lugar, UBI muestra lo que gana o pierde frente a la mejor opción del motor.
- **Espera:** con 7 comunas, el análisis puede tardar decenas de segundos. El usuario nunca se queda mirando una pantalla quieta: ve cómo se arma el top, con datos reales y un tiempo estimado. **Tiene que verse espectacular.**

## Objetivos, no-objetivos y anti-objetivos

- **Objetivos:**
  - Refinar con mensajes nuevos.
  - Preferencia del usuario frente al motor, con comparación visible.
  - Análisis por etapas en vivo, con animación y temporizador.
- **No-objetivos:**
  - Enviar zona por zona (exigiría reescribir el motor).
  - Historial de versiones.
  - Botones sugeridos.
- **Anti-objetivos:**
  - Animar algo que no sea el análisis real.
  - Un temporizador que llegue a 0 y siga esperando.
  - Romper `/api/analizar`, el plan B o la seguridad.

## Enfoques considerados

- **A) Animación simulada solo en el navegador.** Es barata, pero lo que se anima no es real.
- **B) Etapas reales enviadas por el servidor (elegido).**
- **C) Envío zona por zona.** Los percentiles necesitan todas las zonas; no cabe antes del freeze.

## Decisiones

### 1. Nuevo endpoint aditivo: `POST /api/analizar/stream`

`/api/analizar` no cambia.

**Entrada:** `{ texto: string, historial?: string[] }`.
- `historial` son los mensajes anteriores del usuario, del más antiguo al más reciente, con un máximo de 5.
- Todo pasa por el filtro de seguridad. Si se bloquea, responde 422 en JSON **antes** de empezar el stream, igual que hoy.

**Salida:** `application/x-ndjson`, un evento JSON por línea:

| Evento | Cuándo | Contenido |
|---|---|---|
| `inicio` | de inmediato | `etapas: string[]`, `estimacionMs` |
| `perfil` | al terminar el Intérprete | `perfil`, `zonasPorAnalizar`, `comunas`, `estimacionRestanteMs` |
| `ranking` | al terminar el motor | `ResultadoAnalisis` sin `explicacion` ni `deliberacion` (y con `comparacion` si aplica), `estimacionRestanteMs` |
| `resultado` | al final | el `ResultadoAnalisis` completo, igual que `/api/analizar` |
| `error` | si algo falla a mitad de camino | `mensaje`, `planB: boolean`; si se puede, le sigue un `resultado` del plan B |

**Plan B:** emite los mismos eventos desde el caso guardado, con pausas cortas (~0,6 s, ~1,2 s y ~1,5 s) para que la experiencia sea idéntica.

### 2. Refinar (nivel 1)

- El Intérprete recibe `{ "texto_usuario": <último>, "mensajes_anteriores": [...] }` dentro del mismo JSON aislado.
- Regla nueva en el prompt: «Combina todo lo dicho; si algo se contradice, manda lo más reciente».
- Sin LLM, se interpretan los textos unidos.
- La UI guarda el historial de la sesión y muestra un botón para empezar de nuevo.

### 3. Preferencia frente al motor (nivel 2)

- Sin ubicación, el análisis corre sobre **todas las comunas cargadas** (`zonasUBI()`).
- `perfil.comuna`, que hoy recorta el análisis, pasa a ser la **preferencia**: el top sale de la comuna preferida (**la preferencia manda en el top**, decidido).
- El motor también calcula la mejor zona global.
- Con ubicación, se mantiene el comportamiento de hoy: análisis dentro del radio.

### 4. Comparación (nivel 3)

**Contrato:** `ResultadoAnalisis.comparacion?` existe solo cuando hay preferencia **y** la mejor zona global queda fuera de ella. Si la mejor global cae dentro de la preferencia, se omite y la UI dice «tu preferencia ya es la mejor opción».

```ts
interface ComparacionPreferencia {
  preferencia: { comunas: ComunaUBI[]; mejor: ZonaRankeada };
  motor: { comuna: ComunaUBI; mejor: ZonaRankeada };
  diferencia: { puntajeFinal: number; porFactor: Partial<Record<FactorId, number>> }; // motor − preferencia, en percentiles
  frase: string; // plantilla por código, ej. «Si consideras Ñuñoa ganarías 9 puntos, sobre todo en costo (+21) y acceso en Metro (+12)»
}
```

**UI:** una tarjeta lado a lado y el radar con la opción del motor superpuesta (el modo `comparacion` ya existe). En el mapa, las dos zonas se destacan unidas por un arco.

### 5. Animación y temporizador (lo que tiene que verse espectacular)

**Cuando llega `perfil`:**
- La cámara vuela al centro de la búsqueda: la ubicación, la comuna preferida o el centro de las comunas cargadas.
- Los factores elegidos aparecen uno por uno en el perfil.

**Cuando llega `ranking`, el top se arma en el mapa:**
1. Las zonas consideradas aparecen en **ondas desde el centro hacia afuera**, ordenadas por distancia.
2. Las vetadas por el Plan Regulador destellan en rojo y se apagan.
3. Las candidatas laten.
4. Las 3 del top **se elevan** (extrusión 3D de MapLibre) con su número.

Después siguen la pintura por departamento y la secuencia del veto, que ya existen.

**Temporizador:**
- Una barra con las etapas: «Entendiendo tu negocio», «Revisando N zonas en K comunas», «Aplicando el Plan Regulador» y «Los departamentos deliberan».
- Una cuenta regresiva de unos segundos.
- La estimación sale del servidor: zonas × milisegundos medidos por zona, más el promedio de cada agente. Se recalibra con cada evento.
- Si el tiempo estimado se acaba antes de terminar, muestra «casi listo» y no un número negativo.

Todo respeta `prefers-reduced-motion`: en ese caso salta directo al estado final.

## Restricciones

- **Tamaño de respuesta:** con 7 comunas, las geometrías de todas las zonas no caben en una respuesta (Vercel corta cerca de 4,5 MB). En `ranking` y `resultado`, `zonas` lleva solo las de la comuna preferida, las del top y las de la comparación. `todas` y `descartadas` llevan sus puntajes sin evidencia, igual que `recortarEvidencia`.
- **Rendimiento:** hay que medir el análisis con las 7 comunas apenas estén cargadas. Si supera unos 20 s, la comparación se limita a la comuna preferida más las comunas que nombra el usuario.
- **Aditivo:** `/api/analizar`, los contratos que existen y los casos del plan B siguen funcionando.

## Lo que queda a criterio de quien implemente

- Los nombres de los hooks y componentes, por ejemplo `useAnalisisEnVivo`, `BarraEtapas` y `TarjetaComparacion`.
- Las curvas y duraciones exactas de la animación, siempre que en total dure menos de 4 s y se pueda saltar.
- La frase de plantilla, siempre que cada cifra salga de `diferencia`.
- `data/mock/etapas-analisis.ndjson` como mock para que la UI trabaje en paralelo.
