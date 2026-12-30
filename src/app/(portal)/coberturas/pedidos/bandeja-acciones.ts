"use server";

import { exigirCoberturas } from "@/lib/auth";
import { MAXIMO_FILAS_EXCEL, validarConsultaBandeja, validarFiltrosBandeja, type RespuestaBandeja } from "@/lib/coberturas/bandeja-pedidos";
import { leerBandeja, leerFilasParaExcel } from "@/lib/coberturas/bandeja-pedidos-lectura";
import { nombreArchivoExcel, type FilaExcel } from "@/lib/coberturas/padron";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { filasPedidosParaExcel } from "@/lib/coberturas/pedidos-vista";
import { TEXTOS } from "@/lib/coberturas/textos";
import { hoyAR } from "@/lib/novedades/fechas";

// Búsqueda, filtros, paginado y Excel de la bandeja de pedidos (datos de salud).
// El texto buscado y los filtros viajan solo en el cuerpo de la Server Action:
// nunca en la URL. Nada de esto se loguea: los errores llevan solo el código
// (y logging.serverFunctions está apagado en next.config.ts para que el modo
// desarrollo tampoco imprima los argumentos).

export type ResultadoBandeja = { ok: true; datos: RespuestaBandeja } | { ok: false; error: string };

export type ResultadoExcelPedidos =
  | { ok: true; filas: FilaExcel[]; archivo: string }
  | { ok: false; error: string };

function registrarFallo(accion: string, e: unknown) {
  // Solo el código que arma bandeja-pedidos-lectura: sin filtros ni datos.
  console.error(`${accion} falló:`, e instanceof Error ? e.message : "error");
}

export async function buscarPedidos(consulta: unknown): Promise<ResultadoBandeja> {
  await exigirCoberturas();
  const valida = validarConsultaBandeja(consulta);
  if (!valida) return { ok: false, error: TEXTOS_PEDIDOS.errorBandeja };
  try {
    return { ok: true, datos: await leerBandeja(valida.filtros, valida.pagina) };
  } catch (e) {
    registrarFallo("buscarPedidos", e);
    return { ok: false, error: TEXTOS_PEDIDOS.errorBandeja };
  }
}

export async function exportarPedidos(filtros: unknown): Promise<ResultadoExcelPedidos> {
  await exigirCoberturas();
  const validos = validarFiltrosBandeja(filtros);
  if (!validos) return { ok: false, error: TEXTOS_PEDIDOS.errorBandeja };
  try {
    const leidas = await leerFilasParaExcel(validos);
    if (leidas.demasiadas) return { ok: false, error: TEXTOS_PEDIDOS.excelDemasiados(MAXIMO_FILAS_EXCEL) };
    return { ok: true, filas: filasPedidosParaExcel(leidas.filas), archivo: nombreArchivoExcel("pedidos", hoyAR()) };
  } catch (e) {
    registrarFallo("exportarPedidos", e);
    return { ok: false, error: TEXTOS.errorExcel };
  }
}
