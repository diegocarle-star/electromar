// Vista y filtros de la bandeja de pedidos (Coberturas especiales, Etapa 2).
// Funciones puras (sin base ni red), probadas en pruebas/coberturas. Sin
// "server-only" y solo con imports relativos: las usan el servidor y la UI.
//
// Regla de privacidad: una FilaPedidoBandeja NUNCA lleva el nombre real ni el
// DNI de un afiliado confidencial (afiliadoNombre ya resuelto con su código y
// afiliadoDni = null desde el servidor).

import {
  ESTADOS_PEDIDO,
  esEstadoTerminal,
  NOMBRE_ESTADO_PEDIDO,
  NOMBRE_ESTADO_SUR,
  type EstadoPedido,
  type EstadoSurPedido,
} from "./estados";
import { TEXTOS_CONTROL, textoExcelControl } from "./control-droga-textos";
import { fechaCorta } from "./formato";
import { diasHastaCompra, diasHastaDispensa } from "./kpis";
import type { FilaExcel } from "./padron";
import { TEXTOS_PEDIDOS } from "./pedidos-textos";
import type { ItemSur } from "./sur";
import { NOMBRE_CIRCUITO, TEXTOS, type Circuito } from "./textos";

export type FilaPedidoBandeja = {
  id: number;
  numero: number;
  afiliadoId: number;
  afiliadoNombre: string; // ya resuelto en servidor: el código si es confidencial
  afiliadoDni: string | null; // null si es confidencial: su DNI solo está en la ficha
  esConfidencial: boolean;
  ente: string | null;
  entidad: string | null;
  circuito: Circuito;
  estado: EstadoPedido;
  fechaRecepcion: string;
  fechaAutorizacion: string | null;
  fechaDispensa: string | null;
  precioGuia: number | null;
  drogueriaAdjudicada: string | null;
  montoAdjudicado: number | null;
  cantidadCotizaciones: number;
  surEstado: EstadoSurPedido;
  itemsSur: readonly Pick<ItemSur, "aplicaSur" | "montoSur">[];
  totalSur: number;
  resumenItems: string;
  itemsTexto: string;
  lugarEntrega: string | null;
  observaciones: string | null;
  importado: boolean;
};

// Lo que muestra una fila de la bandeja paginada: la misma fila sin el texto de
// ítems ni el detalle de SUR por ítem (la base ya los resolvió para buscar y sumar).
// itemsControlados e itemsSinAutorizar: el control de la droga que quedó guardado al crear el
// pedido (0 en los importados y los creados antes: no se inventa). Opcionales: una fila vieja no los trae.
export type FilaPedidoLista = Omit<FilaPedidoBandeja, "itemsSur" | "itemsTexto"> & {
  itemsControlados?: number;
  itemsSinAutorizar?: number;
};

export type EstadoFiltroPedidos = EstadoPedido | "en_curso" | "";

export type FiltrosPedidos = {
  texto: string;
  estado: EstadoFiltroPedidos;
  circuito: Circuito | "";
  surEstado: EstadoSurPedido | "";
  // Solo pedidos con algún ítem sin autorizar. Ausente = no filtra.
  sinAutorizar?: boolean;
};

export const FILTROS_PEDIDOS_VACIOS: FiltrosPedidos = {
  texto: "",
  estado: "",
  circuito: "",
  surEstado: "",
};

export type ConteoPedidos = Record<EstadoPedido, number> & {
  todos: number;
  en_curso: number;
};

const dos = (n: number) => String(n).padStart(2, "0");
const sinTildes = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function formatoNumeroAR(n: number): string {
  const neg = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  const texto = Number.isInteger(abs) ? String(abs) : String(Math.round(abs * 100) / 100).replace(".", ",");
  const [ent, dec] = texto.split(",");
  const miles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return dec !== undefined ? `${neg}${miles},${dec}` : `${neg}${miles}`;
}

export function formatoMoneda(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return TEXTOS.dniOculto;
  const neg = n < 0 ? "-" : "";
  const [ent, dec] = Math.abs(n).toFixed(2).split(".");
  const miles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg}$ ${miles},${dec}`;
}

// Convierte un timestamp ISO a horario fijo de Argentina (UTC-3): "DD/MM/AAAA HH:mm".
export function formatoFechaHoraAR(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const ar = new Date(ms - 3 * 3600 * 1000);
  return `${dos(ar.getUTCDate())}/${dos(ar.getUTCMonth() + 1)}/${ar.getUTCFullYear()} ${dos(ar.getUTCHours())}:${dos(ar.getUTCMinutes())}`;
}

// Resumen de la columna "Medicación" a partir del primer ítem y la cantidad total.
export function armarResumenItemsCorto(
  primero: { descripcion: string; cantidad: number; cantidadTexto?: string | null } | null,
  cantidadItems: number,
): string {
  if (!primero || cantidadItems <= 0) return TEXTOS_PEDIDOS.sinItems;
  const base = primero.cantidadTexto
    ? `${primero.descripcion} · ${primero.cantidadTexto}`
    : `${primero.descripcion} × ${formatoNumeroAR(primero.cantidad)}`;
  return cantidadItems === 1 ? base : `${base} ${TEXTOS_PEDIDOS.masItems(cantidadItems - 1)}`;
}

export function armarResumenItems(items: readonly { descripcion: string; cantidad: number; cantidadTexto?: string | null }[]): string {
  return armarResumenItemsCorto(items[0] ?? null, items.length);
}

function coincideTextoPedido(f: FilaPedidoBandeja, texto: string): boolean {
  const limpio = sinTildes(texto.trim());
  if (limpio === "") return true;
  const numeroBuscado = limpio.replace(/^#/, "");
  if (/^\d+$/.test(numeroBuscado) && String(f.numero).includes(numeroBuscado)) return true;
  const soloDigitos = limpio.replace(/[.\s]/g, "");
  if (/^\d+$/.test(soloDigitos) && f.afiliadoDni?.includes(soloDigitos)) return true;
  if (sinTildes(f.afiliadoNombre).includes(limpio)) return true;
  if (sinTildes(f.itemsTexto).includes(limpio)) return true;
  if (f.drogueriaAdjudicada && sinTildes(f.drogueriaAdjudicada).includes(limpio)) return true;
  return false;
}

export function filtrarPedidos(filas: readonly FilaPedidoBandeja[], f: FiltrosPedidos): FilaPedidoBandeja[] {
  return filas.filter((fila) => {
    if (!coincideTextoPedido(fila, f.texto)) return false;
    if (f.circuito !== "" && fila.circuito !== f.circuito) return false;
    if (f.surEstado !== "" && fila.surEstado !== f.surEstado) return false;
    if (f.estado === "en_curso") return !esEstadoTerminal(fila.estado);
    if (f.estado !== "" && fila.estado !== f.estado) return false;
    return true;
  });
}

export function contarPedidosPorEstado(filas: readonly FilaPedidoBandeja[]): ConteoPedidos {
  const conteo: ConteoPedidos = {
    todos: filas.length,
    en_curso: 0,
    recibida: 0,
    en_cotizacion: 0,
    en_autorizacion: 0,
    adjudicado: 0,
    disponible: 0,
    dispensado: 0,
    anulado: 0,
  };
  for (const f of filas) {
    conteo[f.estado] += 1;
    if (!esEstadoTerminal(f.estado)) conteo.en_curso += 1;
  }
  return conteo;
}

export function filasPedidosParaExcel(filas: readonly FilaPedidoLista[]): FilaExcel[] {
  return filas.map((f) => ({
    "N°": f.numero,
    Recepción: fechaCorta(f.fechaRecepcion),
    // Confidenciales llevan su código en Afiliado y "—" en DNI.
    Afiliado: f.afiliadoNombre,
    DNI: f.afiliadoDni ?? TEXTOS.dniOculto,
    Ente: f.ente ?? "",
    Entidad: f.entidad ?? "",
    Circuito: NOMBRE_CIRCUITO[f.circuito],
    Medicación: f.resumenItems,
    Estado: NOMBRE_ESTADO_PEDIDO[f.estado],
    Cotizaciones: f.cantidadCotizaciones,
    "Droguería adjudicada": f.drogueriaAdjudicada ?? "",
    "Monto adjudicado": f.montoAdjudicado ?? "",
    "Precio guía": f.precioGuia ?? "",
    Autorización: f.fechaAutorizacion ? fechaCorta(f.fechaAutorizacion) : "",
    Dispensa: f.fechaDispensa ? fechaCorta(f.fechaDispensa) : "",
    "Días hasta compra": diasHastaCompra(f) ?? "",
    "Días hasta dispensa": diasHastaDispensa(f) ?? "",
    SUR: NOMBRE_ESTADO_SUR[f.surEstado],
    "Monto SUR": f.totalSur > 0 ? f.totalSur : "",
    "Lugar de entrega": f.lugarEntrega ?? "",
    Observaciones: f.observaciones ?? "",
    Histórico: f.importado ? "Sí" : "No",
    [TEXTOS_CONTROL.columnaControl]: textoExcelControl(f.itemsSinAutorizar, f.itemsControlados),
  }));
}

export const ESTADOS_PEDIDO_ORDEN = ESTADOS_PEDIDO;
