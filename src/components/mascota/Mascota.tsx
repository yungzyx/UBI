"use client";

import type { Map as MapaMapLibre } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type Animo,
  FRASE_DESPIERTA,
  FRASE_MAREO,
  FRASES,
  FRASES_TOQUE,
  IMAGENES_MASCOTA,
  SUENO_MS,
  TOQUES_MAREO,
  VENTANA_MAREO_MS,
  animoDeApp,
  imagenDe,
} from "./animo";
import estilos from "./Mascota.module.css";
import { FRASE_PARADA, FRASES_PASEO, PASEO_MS, type Parada, siguienteParada } from "./paseo";
import { usePaseo } from "./usePaseo";

export interface MascotaProps {
  cargando: boolean;
  error: boolean;
  aviso: "pregunta" | "rechazo" | null;
  /** Cambia con cada resultado nuevo: Ubi lo celebra. */
  resultado: unknown;
  /** Mapa sobre el que camina (pantalla ancha). */
  mapa?: MapaMapLibre | null;
  /** Zonas del top 3 con medalla: Ubi camina a la elegida y pasea entre ellas. */
  paradas?: Parada[];
  seleccion?: string | null;
  /** Ubi se queda en su dock (por ejemplo, con el marketplace abierto). */
  enCasa?: boolean;
}

interface Efimero {
  animo: Animo;
  ms: number;
}

/**
 * Ubi vive en la esquina del mapa. Respira, parpadea, inclina el cuerpo hacia el cursor, salta al
 * tocarlo y pone la cara de lo que está pasando: piensa mientras UBI analiza, celebra el resultado,
 * pregunta cuando falta contexto y se duerme si nadie lo usa. Con `prefers-reduced-motion` solo
 * cambia de cara.
 */
export function Mascota({
  cargando,
  error,
  aviso,
  resultado,
  mapa = null,
  paradas = [],
  seleccion = null,
  enCasa = false,
}: MascotaProps) {
  const raiz = useRef<HTMLDivElement>(null);
  const [efimero, setEfimero] = useState<Animo | null>(null);
  const [dormido, setDormido] = useState(false);
  const [parpadeando, setParpadeando] = useState(false);
  const [burbuja, setBurbuja] = useState<string | null>(null);
  const [saltos, setSaltos] = useState(0);

  const sostenido = animoDeApp({ cargando, error, aviso });
  const animo: Animo = efimero ?? sostenido ?? (dormido ? "durmiendo" : "reposo");

  // --- Globo de diálogo y ánimos pasajeros -------------------------------------------------------
  const timerEfimero = useRef<ReturnType<typeof setTimeout>>(undefined);
  const timerBurbuja = useRef<ReturnType<typeof setTimeout>>(undefined);

  const decir = useCallback((frase: string, ms = 4200) => {
    clearTimeout(timerBurbuja.current);
    setBurbuja(frase);
    timerBurbuja.current = setTimeout(() => setBurbuja(null), ms);
  }, []);

  const reaccionar = useCallback(({ animo: a, ms }: Efimero) => {
    clearTimeout(timerEfimero.current);
    setEfimero(a);
    timerEfimero.current = setTimeout(() => setEfimero(null), ms);
  }, []);

  useEffect(
    () => () => {
      clearTimeout(timerEfimero.current);
      clearTimeout(timerBurbuja.current);
    },
    [],
  );

  // Saluda al llegar.
  useEffect(() => {
    const t = setTimeout(() => {
      reaccionar({ animo: "saludo", ms: 2600 });
      decir(FRASES.saludo[0], 5200);
    }, 900);
    return () => clearTimeout(t);
  }, [reaccionar, decir]);

  // Mientras analiza, va contando qué hace (frases sin cifras).
  useEffect(() => {
    if (!cargando) return;
    let i = 0;
    decir(FRASES.pensando[0], 3000);
    const t = setInterval(() => {
      i = (i + 1) % FRASES.pensando.length;
      decir(FRASES.pensando[i], 3000);
    }, 2900);
    return () => clearInterval(t);
  }, [cargando, decir]);

  // Celebra cada resultado nuevo.
  const resultadoPrevio = useRef(resultado);
  useEffect(() => {
    if (resultado && resultado !== resultadoPrevio.current) {
      reaccionar({ animo: "celebrando", ms: 2400 });
      decir(FRASES.celebrando[0]);
    }
    resultadoPrevio.current = resultado;
  }, [resultado, reaccionar, decir]);

  useEffect(() => {
    if (aviso === "pregunta") decir(FRASES.curioso[0]);
    else if (aviso === "rechazo" || error) decir(FRASES.ups[0]);
  }, [aviso, error, decir]);

  // --- Parpadeo: cada 2,5 a 6 s, a veces doble ---------------------------------------------------
  useEffect(() => {
    if (animo !== "reposo") return;
    let vivo = true;
    let t: ReturnType<typeof setTimeout>;
    const parpadear = (veces: number) => {
      setParpadeando(true);
      t = setTimeout(() => {
        setParpadeando(false);
        if (vivo && veces > 1) t = setTimeout(() => parpadear(veces - 1), 140);
        else if (vivo) programar();
      }, 130);
    };
    const programar = () => {
      t = setTimeout(() => parpadear(Math.random() < 0.25 ? 2 : 1), 2500 + Math.random() * 3500);
    };
    programar();
    return () => {
      vivo = false;
      clearTimeout(t);
      setParpadeando(false);
    };
  }, [animo]);

  // --- Sueño: se duerme sin actividad y despierta con cualquier gesto ----------------------------
  const ultimaActividad = useRef(0);
  const dormidoRef = useRef(false);
  useEffect(() => {
    dormidoRef.current = dormido;
  }, [dormido]);

  useEffect(() => {
    ultimaActividad.current = Date.now();
    const alActuar = () => {
      ultimaActividad.current = Date.now();
      if (dormidoRef.current) {
        setDormido(false);
        reaccionar({ animo: "saludo", ms: 1800 });
        decir(FRASE_DESPIERTA, 3200);
      }
    };
    const revisar = setInterval(() => {
      if (!dormidoRef.current && Date.now() - ultimaActividad.current > SUENO_MS) {
        setDormido(true);
        setBurbuja(null);
      }
    }, 3000);
    const eventos = ["pointerdown", "keydown", "wheel", "pointermove"] as const;
    for (const e of eventos) window.addEventListener(e, alActuar, { passive: true });
    return () => {
      clearInterval(revisar);
      for (const e of eventos) window.removeEventListener(e, alActuar);
    };
  }, [reaccionar, decir]);

  // Mientras analiza no se duerme.
  useEffect(() => {
    if (cargando) ultimaActividad.current = Date.now();
  }, [cargando]);

  // --- Mira al cursor: inclina el cuerpo hacia donde está (sin re-render) ------------------------
  useEffect(() => {
    const el = raiz.current;
    if (!el || !window.matchMedia("(pointer: fine)").matches) return;
    let cuadro = 0;
    const mover = (e: PointerEvent) => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) / 420;
        const dy = (e.clientY - (r.top + r.height / 2)) / 420;
        el.style.setProperty("--mirar-x", Math.max(-1, Math.min(1, dx)).toFixed(3));
        el.style.setProperty("--mirar-y", Math.max(-1, Math.min(1, dy)).toFixed(3));
      });
    };
    window.addEventListener("pointermove", mover, { passive: true });
    return () => {
      cancelAnimationFrame(cuadro);
      window.removeEventListener("pointermove", mover);
    };
  }, []);

  // --- Tocarlo: salta y dice algo; muchos toques seguidos lo marean ------------------------------
  const toques = useRef<number[]>([]);
  const indiceFrase = useRef(0);
  const tocar = useCallback(() => {
    setSaltos((n) => n + 1);
    const ahora = Date.now();
    toques.current = [...toques.current.filter((t) => ahora - t < VENTANA_MAREO_MS), ahora];
    if (toques.current.length >= TOQUES_MAREO) {
      toques.current = [];
      reaccionar({ animo: "ups", ms: 1800 });
      decir(FRASE_MAREO, 2800);
      return;
    }
    reaccionar({ animo: "celebrando", ms: 1100 });
    decir(FRASES_TOQUE[indiceFrase.current % FRASES_TOQUE.length], 3600);
    indiceFrase.current += 1;
  }, [reaccionar, decir]);

  // --- Caminar sobre el mapa: a la zona elegida; si nadie hace nada, pasea entre las del top -----
  const [paseo, setPaseo] = useState<Parada | null>(null);
  const elegida = paradas.find((p) => p.id === seleccion) ?? paradas[0] ?? null;
  const enPaseo = paseo && paradas.some((p) => p.id === paseo.id) ? paseo : null;
  const destino = cargando || enCasa ? null : (enPaseo ?? elegida);

  // Elegir otra zona corta el paseo: Ubi va a la elegida.
  useEffect(() => {
    setPaseo(null);
  }, [seleccion, paradas]);

  const elegidaRef = useRef(elegida);
  const paseoRef = useRef(enPaseo);
  useEffect(() => {
    elegidaRef.current = elegida;
    paseoRef.current = enPaseo;
  }, [elegida, enPaseo]);

  const ultimoPaseo = useRef(0);
  useEffect(() => {
    if (paradas.length < 2 || cargando || enCasa) return;
    const t = setInterval(() => {
      const ahora = Date.now();
      if (dormidoRef.current || ahora - ultimaActividad.current < PASEO_MS || ahora - ultimoPaseo.current < PASEO_MS) return;
      ultimoPaseo.current = ahora;
      setPaseo(siguienteParada(paradas, (paseoRef.current ?? elegidaRef.current)?.id ?? null));
    }, 2000);
    return () => clearInterval(t);
  }, [paradas, cargando, enCasa]);

  const frasePaseo = useRef(0);
  const alLlegar = useCallback(
    (parada: Parada) => {
      if (paseoRef.current?.id === parada.id) {
        reaccionar({ animo: "curioso", ms: 2200 });
        decir(FRASES_PASEO[frasePaseo.current++ % FRASES_PASEO.length], 3200);
        return;
      }
      reaccionar({ animo: "celebrando", ms: 1800 });
      decir(FRASE_PARADA[parada.puesto]);
    },
    [reaccionar, decir],
  );
  usePaseo(raiz, mapa, destino, alLlegar);

  const imagen = imagenDe(animo, parpadeando);

  return (
    <div ref={raiz} className={estilos.mascota} data-animo={animo}>
      {burbuja ? (
        <p key={burbuja} className={estilos.burbuja} role="status">
          {burbuja}
        </p>
      ) : null}
      <button
        type="button"
        className={estilos.cuerpo}
        onClick={tocar}
        aria-label="Ubi, la mascota de UBI. Tócala para que te salude."
      >
        <span className={estilos.sombra} aria-hidden />
        <span key={saltos} className={saltos ? `${estilos.mirada} ${estilos.salto}` : estilos.mirada}>
          <span className={estilos.vida}>
            {IMAGENES_MASCOTA.map((nombre) => (
              // eslint-disable-next-line @next/next/no-img-element -- 8 WebP de 12 KB apilados: cambiar de cara no debe parpadear.
              <img
                key={nombre}
                src={`/mascota/${nombre}.webp`}
                alt=""
                width={320}
                height={320}
                draggable={false}
                data-visible={nombre === imagen}
              />
            ))}
          </span>
        </span>
        {animo === "durmiendo" ? (
          <span className={estilos.zzz} aria-hidden>
            <span>z</span>
            <span>z</span>
            <span>z</span>
          </span>
        ) : null}
      </button>
    </div>
  );
}
