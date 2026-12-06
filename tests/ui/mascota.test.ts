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
