import type { TablaTramites } from "@/lib/tramites";
import type { Fuente } from "@/lib/types";

/**
 * FIXTURE DE PRUEBA: tabla de trámites inventada solo para los tests del Gestor de trámites.
 * NO es dato real ni está verificada; la tabla real es data/tramites.json (la escribe la persona 1).
 */
const fuente = (detalle: string): Fuente => ({ nombre: "Fixture de prueba (no es dato real)", detalle, fecha: "2026-12-06" });

export const TABLA_TRAMITES_FIXTURE: TablaTramites = {
  version: "fixture",
  comuna: "Providencia",
  datoDeEjemplo: true,
  advertencia: "Fixture de prueba",
  tramites: [
    {
      id: "patente_comercial",
      nombre: "Patente comercial (fixture)",
      institucion: "Municipalidad de Providencia",
      paraQue: "Autoriza a ejercer la actividad comercial en el local.",
      requisitos: ["Inicio de actividades", "Contrato de arriendo"],
      dondeSeHace: { canal: "en_linea", url: "https://ejemplo.invalid/patente" },
      dependeDe: ["inicio_actividades", "resolucion_sanitaria", "informaciones_previas"],
      activadoPor: { siempre: true },
      plazo: { texto: "10 días hábiles", fuente: fuente("plazo patente") },
      fuente: fuente("patente comercial"),
    },
    {
      id: "patente_alcoholes",
      nombre: "Patente de alcoholes (fixture)",
      institucion: "Municipalidad de Providencia",
      paraQue: "Autoriza el expendio de bebidas alcohólicas.",
      requisitos: ["Patente comercial"],
      dondeSeHace: { canal: "presencial" },
      dependeDe: ["patente_comercial"],
      activadoPor: { condiciones: ["vende_alcohol"] },
      fuente: fuente("patente de alcoholes"),
    },
    {
      id: "inicio_actividades",
      nombre: "Inicio de actividades (fixture)",
      institucion: "SII",
      paraQue: "Registra el negocio ante el SII para poder emitir boletas.",
      requisitos: ["RUT"],
      dondeSeHace: { canal: "en_linea" },
      dependeDe: [],
      activadoPor: { siempre: true },
      fuente: fuente("inicio de actividades"),
    },
    {
      id: "resolucion_sanitaria",
      nombre: "Resolución sanitaria (fixture)",
      institucion: "SEREMI de Salud RM",
      paraQue: "Autoriza el local para elaborar o vender alimentos.",
      requisitos: ["Plano del local"],
      dondeSeHace: { canal: "en_linea" },
      dependeDe: ["inicio_actividades"],
      activadoPor: { condiciones: ["elabora_alimentos", "vende_alimentos_envasados"] },
      fuente: fuente("resolución sanitaria"),
    },
    {
      id: "informaciones_previas",
      nombre: "Certificado de informaciones previas (fixture)",
      institucion: "DOM Providencia",
      paraQue: "Informa las normas urbanísticas que rigen el predio.",
      requisitos: ["Dirección o rol del predio"],
      dondeSeHace: { canal: "en_linea" },
      dependeDe: [],
      activadoPor: { siempre: true },
      fuente: fuente("informaciones previas"),
    },
    {
      id: "obra_menor",
      nombre: "Permiso de obra menor (fixture)",
      institucion: "DOM Providencia",
      paraQue: "Autoriza obras menores o el cambio de destino del local.",
      requisitos: ["Planos firmados por un arquitecto"],
      dondeSeHace: { canal: "presencial" },
      dependeDe: ["informaciones_previas"],
      activadoPor: { condiciones: ["obras_o_cambio_destino"] },
      fuente: fuente("obra menor"),
    },
    {
      id: "publicidad",
      nombre: "Permiso de publicidad (fixture)",
      institucion: "Municipalidad de Providencia",
      paraQue: "Autoriza letreros visibles desde la vía pública.",
      requisitos: ["Diseño del letrero"],
      dondeSeHace: { canal: "presencial" },
      dependeDe: ["patente_comercial"],
      activadoPor: { condiciones: ["publicidad_exterior"] },
      fuente: fuente("publicidad"),
    },
  ],
};
