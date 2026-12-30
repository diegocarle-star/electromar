// Posibles duplicados: el mismo afiliado, la misma medicación y la misma fecha de recepción
// en un pedido abierto y en otro ya cerrado (suele ser el mismo pedido cargado dos veces).
// Se avisa en las dos filas; igual se importan las dos.
import { esEstadoTerminal } from "../estados";
import { soloAlfanumerico } from "./planilla";
import type { PedidoImportable } from "./tipos";

// `medicaciones` es el texto de la celda de cada pedido (el primer ítem puede ser solo una parte).
export function indicesConPosibleDuplicado(
  pedidos: readonly PedidoImportable[],
  tieneRecepcionReal: readonly boolean[],
  medicaciones: readonly string[],
): number[] {
  const grupos = new Map<string, number[]>();
  pedidos.forEach((p, i) => {
    if (!tieneRecepcionReal[i]) return;
    const clave = `${p.dni}|${soloAlfanumerico(medicaciones[i])}|${p.fecha_recepcion}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), i]);
  });

  const marcados: number[] = [];
  for (const indices of grupos.values()) {
    const hayAbierto = indices.some((i) => !esEstadoTerminal(pedidos[i].estado));
    const hayCerrado = indices.some((i) => esEstadoTerminal(pedidos[i].estado));
    if (hayAbierto && hayCerrado) marcados.push(...indices);
  }
  return marcados.sort((a, b) => a - b);
}
