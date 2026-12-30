// Compulsa de cotizaciones por pedido total (Coberturas especiales, Etapa 2).
// Espejo en TypeScript de la lógica de adjudicación en SQL. Sin "server-only".
import type { EstadoCotizacion, TipoOferta } from "./estados";

export type CotizacionCompulsa = {
  id: number;
  drogueriaId: number;
  drogueriaNombre?: string;
  estado: EstadoCotizacion;
  tipoOferta: TipoOferta;
  importe: number | null;
  plazoEntrega?: string | null;
  plazoPago?: string | null;
};

export type ResultadoCompulsa<T extends CotizacionCompulsa = CotizacionCompulsa> = {
  mejorOferta: T | null;
  completasElegibles: T[];
  parcialesElegibles: T[];
  noCotizan: T[];
  excluidasPorMarca: T[];
  ahorroVsGuia: number | null;
  porcentajeAhorroVsGuia: number | null;
};

const redondear2 = (n: number) => Math.round(n * 100) / 100;
const porImporteEId = (a: CotizacionCompulsa, b: CotizacionCompulsa) =>
  (a.importe ?? Number.POSITIVE_INFINITY) - (b.importe ?? Number.POSITIVE_INFINITY) || a.id - b.id;

export function esCotizacionAdjudicable(
  cot: Pick<CotizacionCompulsa, "estado" | "tipoOferta" | "importe">,
  exigeMarca: boolean,
): boolean {
  if (cot.estado === "no_cotiza") return false;
  if (typeof cot.importe !== "number" || !Number.isFinite(cot.importe) || cot.importe <= 0) return false;
  return !exigeMarca || cot.tipoOferta === "marca";
}

// Ahorro de un importe (mejor oferta o acordado con el médico) contra el precio guía.
export function ahorroContraGuia(
  importe: number | null,
  precioGuia: number | null,
): { ahorroVsGuia: number | null; porcentajeAhorroVsGuia: number | null } {
  if (importe === null || precioGuia === null || !(precioGuia > 0)) {
    return { ahorroVsGuia: null, porcentajeAhorroVsGuia: null };
  }
  const ahorroVsGuia = redondear2(precioGuia - importe);
  return { ahorroVsGuia, porcentajeAhorroVsGuia: Math.round((ahorroVsGuia / precioGuia) * 1000) / 10 };
}

// Acuerdo con el médico: diferencia contra la mejor cotización (positiva si el médico es más barato).
export function ahorroDelAcuerdo(monto: number | null, mejorOferta: { importe: number | null } | null): number | null {
  if (monto === null || !mejorOferta || mejorOferta.importe === null) return null;
  return redondear2(mejorOferta.importe - monto);
}

// Compara cotizaciones del mismo pedido: la más barata entre las completas
// elegibles gana. Si exigeMarca es true, excluye los alternativos. Las parciales
// van aparte y nunca ganan automáticamente.
export function compararCotizaciones<T extends CotizacionCompulsa>(
  cotizaciones: readonly T[],
  opciones: { exigeMarca?: boolean; precioGuia?: number | null } = {},
): ResultadoCompulsa<T> {
  const exigeMarca = opciones.exigeMarca === true;
  const precioGuia = opciones.precioGuia ?? null;

  const completasElegibles: T[] = [];
  const parcialesElegibles: T[] = [];
  const noCotizan: T[] = [];
  const excluidasPorMarca: T[] = [];

  for (const c of cotizaciones) {
    if (c.estado === "no_cotiza") {
      noCotizan.push(c);
      continue;
    }
    if (exigeMarca && c.tipoOferta === "alternativo") {
      excluidasPorMarca.push(c);
      continue;
    }
    if (!esCotizacionAdjudicable(c, exigeMarca)) continue;
    if (c.estado === "completa") completasElegibles.push(c);
    else parcialesElegibles.push(c);
  }

  completasElegibles.sort(porImporteEId);
  parcialesElegibles.sort(porImporteEId);

  const mejorOferta = completasElegibles[0] ?? null;
  const { ahorroVsGuia, porcentajeAhorroVsGuia } = ahorroContraGuia(mejorOferta?.importe ?? null, precioGuia);

  return {
    mejorOferta,
    completasElegibles,
    parcialesElegibles,
    noCotizan,
    excluidasPorMarca,
    ahorroVsGuia,
    porcentajeAhorroVsGuia,
  };
}

// Cotización que muestra el formulario: la que eligió la persona, mientras siga siendo
// adjudicable; si no eligió, la mejor oferta del momento (o la primera parcial).
export function cotizacionParaAdjudicar<T extends CotizacionCompulsa>(
  cotizaciones: readonly T[],
  exigeMarca: boolean,
  elegidaId: number | null,
): T | null {
  const elegida = cotizaciones.find((c) => c.id === elegidaId && esCotizacionAdjudicable(c, exigeMarca));
  if (elegida) return elegida;
  const { mejorOferta, parcialesElegibles } = compararCotizaciones(cotizaciones, { exigeMarca });
  return mejorOferta ?? parcialesElegibles[0] ?? null;
}

// Coincide con cob_adjudicar: exige motivo si no es completa o si supera el mínimo elegible.
export function requiereMotivoEleccion(
  cotizacion: Pick<CotizacionCompulsa, "id" | "estado" | "tipoOferta" | "importe">,
  cotizaciones: readonly CotizacionCompulsa[],
  exigeMarca = false,
): boolean {
  if (cotizacion.estado !== "completa") return true;
  const { mejorOferta } = compararCotizaciones(cotizaciones, { exigeMarca });
  if (!mejorOferta || mejorOferta.importe === null || cotizacion.importe === null) return false;
  return cotizacion.importe > mejorOferta.importe;
}
