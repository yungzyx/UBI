import { describe, expect, it } from "vitest";
import { avisosConSello, avisosParaGiro, avisosProvidencia, usoEnAviso } from "@/lib/normativa/avisos";
import { zonaPrcEnPunto } from "@/lib/normativa/prc-providencia";
import { dentroDeProvidencia, montoCorregido, normalizar, urlLimpia } from "../../scripts/datos/avisos-providencia";

describe("script: normalización de avisos", () => {
  const f = { portal: "toctoc" as const, tipo: "oficina" as const };

  it("convierte UF a pesos y deja vacío lo que no vino", () => {
    const a = normalizar(f, "https://x.cl/a", { precio: 18, moneda: "UF", superficieUtilM2: 72, publicador: { nombre: "Comosa", telefono: "" } }, 40_000);
    expect(a.precioArriendoMensualCLP).toBe(720_000);
    expect(a.precioPublicado).toEqual({ monto: 18, moneda: "UF" });
    expect(a.superficieM2).toBe(72);
    expect(a.coordenadas).toBeNull();
    expect(a.contacto.telefono).toBeNull();
    expect(a.contacto.publicador).toBe("Comosa");
    expect(a.contacto.urlAviso).toBe("https://x.cl/a");
  });

  it("guarda coordenadas como [lng, lat] y descarta fotos que no son URL", () => {
    const a = normalizar(f, "https://x.cl/a", { latitud: -33.42, longitud: -70.61, fotos: ["https://f/1.jpg", "logo", "https://f/1.jpg"] }, 1);
    expect(a.coordenadas).toEqual([-70.61, -33.42]);
    expect(a.fotos).toEqual(["https://f/1.jpg"]);
  });

  it("los enlaces del publicador quedan absolutos", () => {
    const a = normalizar({ portal: "chilepropiedades", tipo: "local" }, "https://chilepropiedades.cl/ver-publicacion/x/1", { publicador: { whatsappUrl: "/publicacion/1/whatsapp" } }, 1);
    expect(a.contacto.whatsappUrl).toBe("https://chilepropiedades.cl/publicacion/1/whatsapp");
  });

  it("corrige precios mal leídos y descarta los imposibles", () => {
    expect(montoCorregido(1.534551, "CLP")).toBe(1_534_551); // «$1.534.551» leído como decimal
    expect(montoCorregido(18_663, "CLP")).toBeNull(); // bajo el mínimo creíble
    expect(montoCorregido(80, "UF")).toBe(80);
    const enPesos = normalizar(f, "https://x.cl/a", { precio: 1_300_000, moneda: "UF" }, 40_000);
    expect(enPesos.precioPublicado).toEqual({ monto: 1_300_000, moneda: "CLP" }); // UF imposible → pesos
    expect(enPesos.precioArriendoMensualCLP).toBe(1_300_000);
  });

  it("descarta superficies absurdas y contactos que son texto de botón", () => {
    const a = normalizar(f, "https://x.cl/a", { superficieUtilM2: 1, superficieTotalM2: 40, publicador: { email: "VER CORREO", telefono: "VER TELÉFONOS" } }, 1);
    expect(a.superficieM2).toBe(40);
    expect(a.contacto.email).toBeNull();
    expect(a.contacto.telefono).toBeNull();
    const b = normalizar(f, "https://x.cl/a", { publicador: { email: "ana@corredora.cl", telefono: "+56 9 1234 5678" } }, 1);
    expect(b.contacto.email).toBe("ana@corredora.cl");
    expect(b.contacto.telefono).toBe("+56 9 1234 5678");
  });

  it("la caja de Providencia rechaza resultados de otras comunas", () => {
    expect(dentroDeProvidencia([-70.61, -33.43])).toBe(true);
    expect(dentroDeProvidencia([-70.65, -33.45])).toBe(false); // Santiago centro
  });

  it("quita parámetros de seguimiento de las URL", () => {
    expect(urlLimpia("https://www.toctoc.com/a/b_123?utm_source=x&o=y#z")).toBe("https://www.toctoc.com/a/b_123");
  });
});

describe("avisos extraídos", () => {
  const avisos = avisosProvidencia.avisos;

  it("hay avisos de los dos portales y de los dos tipos, sin repetidos", () => {
    expect(new Set(avisos.map((a) => a.portal))).toEqual(new Set(["toctoc", "chilepropiedades"]));
    expect(new Set(avisos.map((a) => a.tipo))).toEqual(new Set(["oficina", "local"]));
    expect(new Set(avisos.map((a) => a.id)).size).toBe(avisos.length);
    expect(new Set(avisos.map((a) => a.url)).size).toBe(avisos.length);
  });

  it("cada aviso enlaza al original y la mayoría trae precio, superficie y foto", () => {
    for (const a of avisos) expect(a.contacto.urlAviso).toMatch(/^https:\/\//);
    const share = (p: (a: (typeof avisos)[0]) => boolean) => avisos.filter(p).length / avisos.length;
    expect(share((a) => a.precioArriendoMensualCLP !== null)).toBeGreaterThan(0.9);
    expect(share((a) => a.coordenadas !== null)).toBeGreaterThan(0.75);
    for (const a of avisos) if (a.coordenadas) expect(a.origenCoordenadas).not.toBeNull();
    expect(share((a) => a.superficieM2 !== null)).toBeGreaterThan(0.7);
    expect(share((a) => a.fotos.length > 0)).toBeGreaterThan(0.7);
  });

  it("los precios en pesos son plausibles para arriendos comerciales", () => {
    for (const a of avisos) {
      if (a.precioArriendoMensualCLP === null) continue;
      expect(a.precioArriendoMensualCLP, a.url).toBeGreaterThan(50_000);
      expect(a.precioArriendoMensualCLP, a.url).toBeLessThan(200_000_000);
    }
  });
});

describe("cruce con normativa", () => {
  it("un aviso con coordenadas en Providencia tiene zona PRC y sello coherentes", () => {
    const enComuna = avisosConSello().filter((a) => a.coordenadas && zonaPrcEnPunto(a.coordenadas));
    expect(enComuna.length).toBeGreaterThan(0);
    for (const a of enComuna) {
      expect(a.sello?.zonaPRC).toBe(zonaPrcEnPunto(a.coordenadas!)!.zona);
      for (const g of a.sello!.girosPermitidos) expect(usoEnAviso(g, a)).toBe("permitido");
    }
  });

  it("avisosParaGiro solo devuelve avisos donde el giro está permitido", () => {
    for (const a of avisosParaGiro("restaurante")) expect(usoEnAviso("restaurante", a)).toBe("permitido");
    const sinUbicacion = avisosConSello().find((a) => !a.coordenadas);
    if (sinUbicacion) expect(usoEnAviso("restaurante", sinUbicacion)).toBe("sin_dato");
  });
});
