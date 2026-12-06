import * as turf from "@turf/turf";
import { describe, expect, it } from "vitest";
import { catalogo } from "@/lib/normativa/giros";
import {
  evaluarUso,
  evaluarUsoEnPunto,
  permitidoContrato,
  usosProvidencia,
  zonaPrcEnPunto,
  zonasPrcProvidencia,
} from "@/lib/normativa/prc-providencia";

const actividades = Object.keys(usosProvidencia.actividades);

describe("tabla de usos del PRC de Providencia", () => {
  it.each(Object.entries(usosProvidencia.zonas))("zona %s clasifica cada actividad exactamente una vez", (_, z) => {
    const todas = [...z.permitidas, ...Object.keys(z.condicionadas), ...z.prohibidas];
    expect(new Set(todas).size).toBe(todas.length);
    expect([...todas].sort()).toEqual([...actividades].sort());
  });

  it("cada giro del catálogo tiene actividad en la tabla y esa actividad existe", () => {
    for (const g of catalogo.giros) {
      const fila = usosProvidencia.giros[g.id];
      expect(fila, g.id).toBeDefined();
      expect(actividades, g.id).toContain(fila.actividad);
    }
    expect(Object.keys(usosProvidencia.giros).sort()).toEqual(catalogo.giros.map((g) => g.id).sort());
  });

  it("toda zona de la capa del MINVU tiene cuadro o una explicación de por qué no", () => {
    for (const zona of Object.keys(zonasPrcProvidencia.conteo)) {
      const r = evaluarUso("cafeteria", zona);
      if (r.estado === "sin_tabla") expect(r.razon, zona).not.toContain("Zona sin cuadro");
      else expect(usosProvidencia.zonas[zona], zona).toBeDefined();
    }
  });
});

describe("evaluarUso: casos verificados contra los cuadros de la ordenanza", () => {
  it.each([
    // [giro, zona, estado, cuadro]
    ["cafeteria", "UR", "condicionado", "32"], // solo sin patente de alcohol
    ["restaurante", "UR", "prohibido", "32"],
    ["jardin_infantil", "UR", "permitido", "32"],
    ["peluqueria", "UR", "prohibido", "32"],
    ["panaderia", "UpR y Er", "permitido", "34"], // actividad productiva permitida
    ["restaurante", "UpR y Er", "condicionado", "34"], // solo complemento de hoteles
    ["gimnasio", "UpR y Er", "prohibido", "34"],
    ["bar", "UpR y E", "prohibido", "35"],
    ["supermercado", "UpR y E", "prohibido", "35"],
    ["veterinaria", "UpR y E", "permitido", "35"],
    ["cafeteria", "UpR y E-CC", "condicionado", "35 bis"],
    ["bar", "UpR y ECr", "permitido", "36"],
    ["clinica", "UpR y ECr", "prohibido", "36"],
    ["supermercado", "UpEC", "prohibido", "37"],
    ["banco", "UpEC", "condicionado", "37"],
    ["academia", "UpEC", "prohibido", "37"],
    ["discoteca", "UpAp e Ir", "prohibido", "38"],
    ["taller_mecanico", "UpAp e Ir", "condicionado", "38"],
    ["lavado_autos", "UpEC", "prohibido", "37"],
  ])("%s en %s → %s (cuadro %s)", (giro, zona, estado, cuadro) => {
    const r = evaluarUso(giro, zona);
    expect(r.estado).toBe(estado);
    expect(r.articulo).toContain(`cuadro ${cuadro}`);
    expect(r.fuente.detalle).toContain(`cuadro ${cuadro}`);
  });

  it("los talleres mecánicos están prohibidos en todas las zonas salvo la condición del cuadro 38", () => {
    for (const zona of Object.keys(usosProvidencia.zonas)) {
      expect(evaluarUso("taller_mecanico", zona).estado).toBe(zona === "UpAp e Ir" ? "condicionado" : "prohibido");
    }
  });

  it("las zonas sin cuadro derivan a la DOM", () => {
    const r = evaluarUso("cafeteria", "ZIM");
    expect(r.estado).toBe("sin_tabla");
    expect(r.razon).toContain("DOM");
    expect(evaluarUso("cafeteria", "PzV").razon).toContain("Parques y plazas");
  });

  it("un giro fuera del catálogo queda sin dato", () => {
    expect(evaluarUso("fabrica_de_cohetes", "UpEC").estado).toBe("sin_dato");
  });

  it("la razón cita el artículo y el cuadro", () => {
    expect(evaluarUso("bar", "UpR y E").razon).toBe(
      "En la zona UpR y E (Zona de uso preferentemente residencial y de equipamiento), «cantinas, bares, pubs y tabernas» está prohibido (Art. 6.2.15, cuadro 35).",
    );
  });

  it("permitidoContrato traduce al contrato de ResultadoNormativa", () => {
    expect(permitidoContrato("permitido")).toBe(true);
    expect(permitidoContrato("prohibido")).toBe(false);
    expect(permitidoContrato("condicionado")).toBe("ambiguo");
    expect(permitidoContrato("sin_tabla")).toBe("ambiguo");
  });
});

describe("capa de zonas del MINVU", () => {
  it("un punto dentro de cada polígono devuelve su zona", () => {
    for (const f of zonasPrcProvidencia.features.slice(0, 40)) {
      const p = turf.pointOnFeature(f).geometry.coordinates as [number, number];
      expect(zonaPrcEnPunto(p)?.zona).toBeDefined();
    }
  });

  it("un punto fuera de Providencia no tiene zona", () => {
    expect(zonaPrcEnPunto([-70.65, -33.45])).toBeUndefined(); // Santiago centro
    expect(evaluarUsoEnPunto("cafeteria", [-70.65, -33.45]).estado).toBe("sin_tabla");
  });
});
