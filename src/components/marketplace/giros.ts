const ETIQUETAS_GIRO: Record<string, string> = {
  cafeteria: "Cafetería",
  panaderia: "Panadería",
  jardin_infantil: "Jardín infantil",
  restaurante: "Restaurante",
  comercio_menor: "Comercio menor",
  oficina: "Oficina",
  servicios_personales: "Servicios personales",
  centro_medico: "Centro médico",
  veterinaria: "Veterinaria",
  gimnasio: "Gimnasio",
  bar: "Bar",
  botilleria: "Botillería",
  vivienda: "Vivienda",
  areas_verdes: "Áreas verdes",
};

export function etiquetaGiro(giro: string): string {
  return ETIQUETAS_GIRO[giro] ?? giro.replaceAll("_", " ");
}
