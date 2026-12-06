export interface CasoDemoTexto {
  id: string;
  texto: string;
}

export const CASOS_DEMO_TEXTOS: CasoDemoTexto[] = [
  {
    id: "restaurante-oficinas",
    texto:
      "Quiero abrir un restaurante de comida peruana en Providencia para trabajadores de oficina cerca del Metro Los Leones, con un arriendo de hasta 2,5 millones.",
  },
  {
    id: "restaurante-metro",
    texto:
      "Busco un local para un restaurante familiar cerca del Metro Manuel Montt, con poca competencia, unos 80 m2 y un arriendo de hasta $1.500.000 al mes.",
  },
  {
    id: "restaurante-barato",
    texto: "Restaurante de almuerzos barato para estudiantes cerca del Metro Salvador, máximo 1,2 millones de arriendo.",
  },
  {
    id: "zapateria-abierta",
    texto: "¿Dónde instalo mi tienda de zapatos en Providencia?",
  },
  {
    id: "veterinaria-abierta",
    texto: "Quiero abrir una clínica veterinaria, ¿dónde me conviene?",
  },
];
