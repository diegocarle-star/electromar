import type { ResumenLotePedidos } from "@/app/(portal)/coberturas/pedidos/importar/acciones";

export const resumenInicialPedidos = (): ResumenLotePedidos => ({
  creados: 0,
  sinCambios: 0,
  conProblemas: 0,
  afiliadosCreados: 0,
  drogueriasCreadas: 0,
  cotizacionesCreadas: 0,
  codigos: {},
});

export function sumarResumenPedidos(
  acc: ResumenLotePedidos,
  lote: ResumenLotePedidos,
): ResumenLotePedidos {
  const codigos = { ...acc.codigos };
  for (const [k, v] of Object.entries(lote.codigos)) codigos[k] = (codigos[k] ?? 0) + v;
  return {
    creados: acc.creados + lote.creados,
    sinCambios: acc.sinCambios + lote.sinCambios,
    conProblemas: acc.conProblemas + lote.conProblemas,
    afiliadosCreados: acc.afiliadosCreados + lote.afiliadosCreados,
    drogueriasCreadas: acc.drogueriasCreadas + lote.drogueriasCreadas,
    cotizacionesCreadas: acc.cotizacionesCreadas + lote.cotizacionesCreadas,
    codigos,
  };
}
