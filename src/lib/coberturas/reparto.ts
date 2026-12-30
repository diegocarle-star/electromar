// Repartir un pedido entre droguerías: un medicamento a cada cotización. Espejo en TypeScript de
// cob_repartir_adjudicacion (la base vuelve a controlar todo). Sin "server-only".
// Las sumas y comparaciones van en centavos para no arrastrar errores de decimales.
import { esCotizacionAdjudicable } from "./compulsa";
import type { EstadoCotizacion, TipoOferta } from "./estados";
import { parsearNumero } from "./padron";
import type { DesgloseItem } from "./sur";

export type CotizacionReparto = {
  id: number;
  drogueriaId: number;
  drogueriaNombre: string;
  estado: EstadoCotizacion;
  tipoOferta: TipoOferta;
  importe: number | null;
  desglose: DesgloseItem[] | null;
};

export type OfertaItem = {
  cotizacionId: number;
  drogueriaId: number;
  drogueriaNombre: string;
  tipoOferta: TipoOferta;
  importe: number;
};

export type ItemReparto = { itemId: number; ofertas: OfertaItem[]; masBarata: OfertaItem | null };
export type Reparto = { items: ItemReparto[]; sePuedeRepartir: boolean };

export type ResultadoEleccion = {
  elegidas: { itemId: number; oferta: OfertaItem }[];
  total: number;
  faltaElegir: boolean;
  unaSolaDrogueria: boolean;
  requiereMotivo: boolean;
};

const centavos = (n: number) => Math.round(n * 100);

// Ofertas con precio de cada ítem, de menor a mayor, entre las cotizaciones que se pueden adjudicar.
export function armarReparto(
  cotizaciones: readonly CotizacionReparto[],
  items: readonly { id: number }[],
  exigeMarca: boolean,
): Reparto {
  const elegibles = cotizaciones.filter((c) => esCotizacionAdjudicable(c, exigeMarca));
  const porItem = items.map(({ id: itemId }): ItemReparto => {
    const ofertas = elegibles
      .flatMap((c) => {
        const precio = c.desglose?.find((d) => d.item_id === itemId)?.importe;
        if (precio === undefined) return [];
        const { id: cotizacionId, drogueriaId, drogueriaNombre, tipoOferta } = c;
        return [{ cotizacionId, drogueriaId, drogueriaNombre, tipoOferta, importe: precio }];
      })
      .sort((a, b) => a.importe - b.importe || a.cotizacionId - b.cotizacionId);
    return { itemId, ofertas, masBarata: ofertas[0] ?? null };
  });
  const droguerias = new Set(porItem.flatMap((i) => i.ofertas.map((o) => o.drogueriaId)));
  const sePuedeRepartir = porItem.length >= 2 && porItem.every((i) => i.ofertas.length > 0) && droguerias.size >= 2;
  return { items: porItem, sePuedeRepartir };
}

// eleccion: itemId -> cotizacionId. Una elección que ya no tiene precio cuenta como no elegida.
export function evaluarEleccion(reparto: Reparto, eleccion: Readonly<Record<number, number>>): ResultadoEleccion {
  const elegidas: ResultadoEleccion["elegidas"] = [];
  let total = 0;
  let requiereMotivo = false;
  for (const { itemId, ofertas, masBarata } of reparto.items) {
    const oferta = ofertas.find((o) => o.cotizacionId === eleccion[itemId]);
    if (!oferta || !masBarata) continue;
    elegidas.push({ itemId, oferta });
    total += centavos(oferta.importe);
    if (centavos(oferta.importe) > centavos(masBarata.importe)) requiereMotivo = true;
  }
  const faltaElegir = elegidas.length < reparto.items.length;
  const unaSolaDrogueria = !faltaElegir && new Set(elegidas.map((e) => e.oferta.drogueriaId)).size === 1;
  return { elegidas, total: total / 100, faltaElegir, unaSolaDrogueria, requiereMotivo };
}

// Mismo texto que arma la bandeja: nombres distintos, en orden, unidos con " + ".
export function nombresRepartidos(nombres: readonly string[]): string {
  return [...new Set(nombres)].sort((a, b) => a.localeCompare(b, "es")).join(" + ");
}

// Para avisar (sin bloquear) que los precios por medicamento no suman el total cargado.
export function diferenciaDePrecios(precios: readonly string[], total: string): { suma: number; total: number } | null {
  if (precios.length < 2) return null;
  const numeros = precios.map(parsearNumero).filter((n) => n !== null);
  const cargado = parsearNumero(total);
  if (numeros.length === 0 || typeof cargado !== "number") return null;
  let suma = 0;
  for (const n of numeros) {
    if (n === "invalido") return null;
    suma += centavos(n);
  }
  return suma === centavos(cargado) ? null : { suma: suma / 100, total: cargado };
}
