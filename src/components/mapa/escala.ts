export const PALETA_PUNTAJE = ["#edf8b1", "#7fcdbb", "#41b6c4", "#2c7fb8", "#253494"] as const;

export interface ClaseEscala {
  desde: number;
  hasta: number;
  color: string;
}

export function crearEscala(valores: number[]): ClaseEscala[] {
  if (valores.length === 0) return [];
  const minimo = Math.floor(Math.min(...valores));
  const maximo = Math.ceil(Math.max(...valores));
  if (maximo === minimo) {
    return [{ desde: minimo, hasta: maximo, color: PALETA_PUNTAJE[PALETA_PUNTAJE.length - 1] }];
  }
  const clases = PALETA_PUNTAJE.length;
  const paso = (maximo - minimo) / clases;
  return PALETA_PUNTAJE.map((color, i) => ({
    desde: minimo + paso * i,
    hasta: i === clases - 1 ? maximo : minimo + paso * (i + 1),
    color,
  }));
}

export function colorPara(valor: number, escala: ClaseEscala[]): string {
  let color = escala[0]?.color ?? PALETA_PUNTAJE[0];
  for (const clase of escala) {
    if (valor >= clase.desde) color = clase.color;
  }
  return color;
}
