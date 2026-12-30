import "server-only";
import {
  argumentosRpcBandeja,
  desdeDePagina,
  MAXIMO_FILAS_EXCEL,
  parsearRespuestaBandeja,
  sinPedidosRepetidos,
  TAMANO_LOTE_EXCEL,
  TAMANO_PAGINA_BANDEJA,
  type RespuestaBandeja,
} from "@/lib/coberturas/bandeja-pedidos";
import type { FilaPedidoLista, FiltrosPedidos } from "@/lib/coberturas/pedidos-vista";
import { createClient } from "@/lib/supabase/server";

// Lectura de la bandeja de pedidos por la RPC cob_bandeja_pedidos (security
// invoker: con la sesión de quien mira, RLS deja pasar solo a quien tiene
// gestiona_coberturas). Los errores llevan solo el código, nunca los filtros.

async function pedirBandeja(
  filtros: FiltrosPedidos,
  limite: number,
  desde: number,
  conResumen: boolean,
): Promise<RespuestaBandeja> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_bandeja_pedidos", argumentosRpcBandeja(filtros, limite, desde, conResumen));
  if (error) throw new Error(`cob_bandeja_pedidos: ${error.code ?? "sin_codigo"}`);
  const respuesta = parsearRespuestaBandeja(data);
  if (!respuesta) throw new Error("cob_bandeja_pedidos: respuesta_invalida");
  return respuesta;
}

// Una página de 50 con total, contadores e indicadores.
export const leerBandeja = (filtros: FiltrosPedidos, pagina: number) =>
  pedirBandeja(filtros, TAMANO_PAGINA_BANDEJA, desdeDePagina(pagina), true);

export type FilasParaExcel = { filas: FilaPedidoLista[]; total: number; demasiadas: boolean };

// Todo lo que cumple los filtros (no solo la página), en lotes, para el Excel.
export async function leerFilasParaExcel(filtros: FiltrosPedidos): Promise<FilasParaExcel> {
  const primero = await pedirBandeja(filtros, TAMANO_LOTE_EXCEL, 0, false);
  if (primero.total > MAXIMO_FILAS_EXCEL) return { filas: [], total: primero.total, demasiadas: true };
  const filas = [...primero.filas];
  while (filas.length < primero.total) {
    const lote = await pedirBandeja(filtros, TAMANO_LOTE_EXCEL, filas.length, false);
    if (lote.filas.length === 0) break;
    filas.push(...lote.filas);
  }
  // Si alguien cargó un pedido entre dos lotes, uno puede venir repetido.
  return { filas: sinPedidosRepetidos(filas), total: primero.total, demasiadas: false };
}
