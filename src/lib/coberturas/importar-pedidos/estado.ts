// Estado de un pedido histórico según la hoja y lo que dicen sus columnas de seguimiento.
import type { EstadoPedido } from "../estados";
import { constaAvisoAlAfiliado, constaEntregado } from "./entrega";
import { constaRetiroCumplido, niegaRetiro, ofreceRetiro } from "./frases-seguimiento";
import type { TipoHojaPedidos } from "./tipos";

export type TextosEstado = {
  // "Dispensa informada por proveedor": texto, o el texto de una fecha suelta.
  dispensa: string;
  dispensaEsFecha: boolean;
  retirada: string;
  retiradaEsFecha: boolean;
  informado: string;
  estadoActual: string;
  // Información de entrega al afiliado, sin los textos de facturación.
  entrega: string;
  autorizaCompra: string;
  autorizaPresupuesto: string;
};

export type EntradaEstado = {
  tipo: TipoHojaPedidos;
  textos: TextosEstado;
  montoTotalOk: boolean;
  hayCotizaciones: boolean;
  fechaCompra: string | null;
  hayFechaPrevia: boolean;
};

export type SalidaEstado = { estado: EstadoPedido; fechaAdjudicacion: string | null };

// En RICHARDET la compra pagada se anota "PAGA …" en la columna de autorización.
const dicePagado = (t: string): boolean => /\bPAG(?:A|O|Ó|ADO|ADA)(?!\p{L})/iu.test(t) && !/\bNO\s+(?:SE\s+)?PAG/i.test(t);
const diceAutoriza = (t: string): boolean => /\bAUTORIZA/i.test(t) && !/\bNO\s+AUTORIZ/i.test(t);

// Que "medicación retirada" tenga texto no alcanza: tiene que ser una fecha sola o decir que se
// entregó o retiró.
function estadoAutorizDispensa(e: EntradaEstado): EstadoPedido {
  const { textos } = e;
  const { estadoActual, entrega } = textos;
  if (textos.retiradaEsFecha || constaRetiroCumplido(textos.retirada)) return "dispensado";
  if (constaRetiroCumplido(estadoActual) || /DISPENSA\s*OK/i.test(estadoActual)) return "dispensado";
  // Un "ENTREGADO" cumplido en la entrega al afiliado cierra el pedido; "para entregar" o "se entrega el" no.
  if (constaEntregado(entrega)) return "dispensado";
  const seguimiento = [textos.dispensa, textos.informado, entrega, textos.retirada, estadoActual];
  // Una fecha suelta en "dispensa informada" es la de compra: no alcanza para estar disponible.
  const dispensaConTexto = textos.dispensa !== "" && !textos.dispensaEsFecha && !niegaRetiro(textos.dispensa);
  const paraRetirar = /DISPONIBLE|RETIRAR/i.test(estadoActual) && !niegaRetiro(estadoActual);
  if (paraRetirar || dispensaConTexto || constaAvisoAlAfiliado(entrega) || seguimiento.some(ofreceRetiro)) return "disponible";
  return "adjudicado";
}

export function resolverEstado(e: EntradaEstado): SalidaEstado {
  const { tipo, textos, fechaCompra } = e;
  const conCompra = (estado: EstadoPedido): SalidaEstado => ({ estado, fechaAdjudicacion: fechaCompra });
  const sinCompra = (estado: EstadoPedido): SalidaEstado => ({ estado, fechaAdjudicacion: null });

  if (tipo === "ok_cierre") return conCompra("dispensado");
  if (tipo === "autoriz_dispensa") return conCompra(estadoAutorizDispensa(e));

  if (tipo === "richardet") {
    const autorizada = diceAutoriza(textos.autorizaPresupuesto) || dicePagado(textos.autorizaPresupuesto) || e.montoTotalOk;
    return autorizada ? conCompra("adjudicado") : sinCompra("en_autorizacion");
  }
  if (tipo === "osyc_ec") {
    if (textos.dispensa !== "") return conCompra("dispensado");
    if (fechaCompra || diceAutoriza(textos.autorizaCompra)) return conCompra("adjudicado");
    return sinCompra(e.hayCotizaciones ? "en_cotizacion" : "recibida");
  }
  // en_proceso o bienestar
  if (tipo === "bienestar" && textos.dispensa !== "") return conCompra("dispensado");
  if (fechaCompra) return conCompra("adjudicado");
  return sinCompra(e.hayCotizaciones || e.hayFechaPrevia ? "en_cotizacion" : "recibida");
}
