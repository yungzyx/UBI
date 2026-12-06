const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const numero = new Intl.NumberFormat("es-CL");

export function formatoCLP(monto: number): string {
  return clp.format(monto);
}

export function formatoM2(superficie: number): string {
  return `${numero.format(superficie)} m²`;
}

export function formatoFecha(isoFecha: string): string {
  const [anio, mes, dia] = isoFecha.slice(0, 10).split("-");
  return dia && mes && anio ? `${dia}-${mes}-${anio}` : isoFecha;
}
