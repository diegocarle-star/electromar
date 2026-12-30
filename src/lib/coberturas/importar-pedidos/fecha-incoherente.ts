// Fecha de compra que no cierra con la recepción real del pedido. Solo se avisa: la fecha se
// importa igual, sin corregirla. Se compara contra la recepción que dice la planilla (no la de
// respaldo, que puede ser la propia compra).
const DIAS_ANTES_TOLERADOS = 30;
const MS_POR_DIA = 86_400_000;
const ANIOS_DESPUES_QUE_CIERRAN = 1;

const anioDe = (iso: string): number => Number(iso.slice(0, 4));

// Incoherente si la compra es más de 30 días anterior a la recepción (incluye una compra de
// 2021 con recepción en 2026) o cae dos años o más después (el año de la recepción o el siguiente sí cierran).
export function esCompraIncoherente(recepcion: string, compra: string): boolean {
  const diasAntes = (Date.parse(recepcion) - Date.parse(compra)) / MS_POR_DIA;
  if (diasAntes > DIAS_ANTES_TOLERADOS) return true;
  return anioDe(compra) > anioDe(recepcion) + ANIOS_DESPUES_QUE_CIERRAN;
}
