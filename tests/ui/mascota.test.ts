import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FRASE_DESPIERTA,
  FRASE_MAREO,
  FRASES,
  FRASES_TOQUE,
  IMAGENES_MASCOTA,
  animoDeApp,
  imagenDe,
} from "@/components/mascota/animo";
import {
  FRASE_PARADA,
  FRASES_PASEO,
  avanzar,
  distanciaM,
  duracionTramoMs,
  interpolar,
  limitar,
  paradasDe,
  siguienteParada,
  suavizar,
} from "@/components/mascota/paseo";
import { resultadoAnalisisMock } from "@/lib/mock";

describe("animoDeApp", () => {
  it("piensa mientras analiza, aunque haya un aviso anterior", () => {
    expect(animoDeApp({ cargando: true, error: true, aviso: "pregunta" })).toBe("pensando");
  });

  it("pone cara de ups ante un error o un rechazo", () => {
    expect(animoDeApp({ cargando: false, error: true, aviso: null })).toBe("ups");
    expect(animoDeApp({ cargando: false, error: false, aviso: "rechazo" })).toBe("ups");
  });

  it("queda curioso cuando UBI pregunta", () => {
    expect(animoDeApp({ cargando: false, error: false, aviso: "pregunta" })).toBe("curioso");
  });

  it("queda libre sin nada que hacer", () => {
    expect(animoDeApp({ cargando: false, error: false, aviso: null })).toBeNull();
  });
});

describe("imagenDe", () => {
  it("solo el reposo parpadea", () => {
    expect(imagenDe("reposo", true)).toBe("parpadeo");
    expect(imagenDe("reposo", false)).toBe("reposo");
    expect(imagenDe("pensando", true)).toBe("pensando");
  });
});

describe("Ubi no da cifras (regla 3: toda cifra cita su fuente)", () => {
  const todas = [...Object.values(FRASES).flat(), ...FRASES_TOQUE, FRASE_MAREO, FRASE_DESPIERTA];
  it.each(todas)("«%s» no trae números", (frase) => {
    expect(frase).not.toMatch(/\d/);
  });
});

describe("imágenes", () => {
  it.each(IMAGENES_MASCOTA)("existe public/mascota/%s.webp", (nombre) => {
    expect(existsSync(join(process.cwd(), "public", "mascota", `${nombre}.webp`))).toBe(true);
  });
});

describe("paseo de Ubi por el mapa", () => {
  it("avanza a velocidad constante y llega cuando queda cerca", () => {
    const uno = avanzar({ x: 0, y: 0 }, { x: 100, y: 0 }, 10);
    expect(uno).toEqual({ punto: { x: 10, y: 0 }, llegado: false });
    expect(avanzar({ x: 95, y: 0 }, { x: 100, y: 0 }, 10)).toEqual({ punto: { x: 100, y: 0 }, llegado: true });
  });

  it("se queda en el espacio libre entre los rieles", () => {
    const caja = { x0: 400, x1: 1000, y0: 120, y1: 800 };
    expect(limitar({ x: 50, y: 900 }, caja)).toEqual({ x: 400, y: 800 });
    expect(limitar({ x: 600, y: 300 }, caja)).toEqual({ x: 600, y: 300 });
    // Pantalla tan angosta que no queda espacio: al centro, sin oscilar.
    expect(limitar({ x: 0, y: 0 }, { x0: 500, x1: 300, y0: 0, y1: 10 })).toEqual({ x: 400, y: 0 });
  });

  it("las paradas son el top elegible con su centroide y medalla", () => {
    const resultado = resultadoAnalisisMock;
    const paradas = paradasDe(resultado);
    expect(paradas.map((p) => p.puesto)).toEqual([1, 2, 3]);
    expect(paradas[0].id).toBe(resultado.top[0].zona);
    expect(paradas[0].centroide).toEqual(resultado.zonas.find((z) => z.id === paradas[0].id)?.centroide);
    expect(paradasDe(null)).toEqual([]);
  });

  it("una zona no permitida nunca es parada", () => {
    const resultado = resultadoAnalisisMock;
    const conVeto = { ...resultado, top: resultado.top.map((z, i) => (i === 0 ? { ...z, normativa: { ...z.normativa, permitido: false as const } } : z)) };
    expect(paradasDe(conVeto).map((p) => p.id)).not.toContain(resultado.top[0].zona);
  });

  it("pasea a la siguiente zona del top, en orden y dando la vuelta", () => {
    const paradas = paradasDe(resultadoAnalisisMock);
    expect(siguienteParada(paradas, paradas[0].id)?.id).toBe(paradas[1].id);
    expect(siguienteParada(paradas, paradas[2].id)?.id).toBe(paradas[0].id);
    expect(siguienteParada(paradas.slice(0, 1), paradas[0].id)).toBeNull();
  });

  it.each([...Object.values(FRASE_PARADA), ...FRASES_PASEO])("«%s» no trae números", (frase) => {
    expect(frase).not.toMatch(/\d/);
  });
});

describe("caminar de una medalla a otra", () => {
  it("mide la distancia real entre zonas", () => {
    // ~1 km hacia el norte en Santiago.
    const d = distanciaM([-70.61, -33.44], [-70.61, -33.431]);
    expect(d).toBeGreaterThan(990);
    expect(d).toBeLessThan(1010);
  });

  it("tarda más que el vuelo de la cámara y tiene tope", () => {
    expect(duracionTramoMs(0)).toBe(2200);
    expect(duracionTramoMs(1000)).toBe(2400);
    expect(duracionTramoMs(50_000)).toBe(3600);
  });

  it("recorre el tramo de punta a punta, arrancando y frenando suave", () => {
    expect(interpolar([0, 0], [10, 20], 0.5)).toEqual([5, 10]);
    expect(suavizar(0)).toBe(0);
    expect(suavizar(1)).toBe(1);
    expect(suavizar(0.5)).toBe(0.5);
    expect(suavizar(0.1)).toBeLessThan(0.1);
  });
});
