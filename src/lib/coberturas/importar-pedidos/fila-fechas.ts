// Fechas de las columnas propias de una fila y control de cuáles quedaron guardadas.
import type { MapaColumnasPedidos } from "./hojas";
import type { Libro } from "./notas";
import { parsearFechaExcel } from "./parsear";
import { esCeldaFecha } from "./planilla";
import type { TipoProblemaPedido } from "./tipos";

export type FechasFila = {
  recepcion: string | null;
  mail: string | null;
  presupuestos: string | null;
  compra: string | null;
  facturadoOsyc: string | null;
};

export function leerFechasFila(
  celdas: readonly unknown[],
  cols: MapaColumnasPedidos,
  hoy: string,
  avisar: (t: TipoProblemaPedido) => void,
): FechasFila {
  const leer = (idx: number | undefined): string | null => {
    if (idx === undefined) return null;
    const r = parsearFechaExcel(celdas[idx], hoy);
    if (r.problema) avisar(r.problema);
    return r.fecha;
  };
  const fechas: FechasFila = {
    recepcion: leer(cols.fechaRecepcion),
    mail: leer(cols.fechaMail),
    presupuestos: leer(cols.fechaPresupuestos),
    compra: leer(cols.fechaCompra),
    facturadoOsyc: leer(cols.facturadoOsyc),
  };
  leer(cols.informadoOsyc);
  return fechas;
}

// Columnas que pueden traer una fecha suelta.
function columnasDeFecha(cols: MapaColumnasPedidos): (number | undefined)[] {
  return [
    cols.fechaRecepcion, cols.fechaMail, cols.fechaPresupuestos, cols.fechaCompra, cols.facturadoOsyc,
    cols.informadoOsyc, cols.dispensaInformada, cols.medicacionRetirada,
  ];
}

// Una celda de fecha se da por guardada solo si esa fecha quedó en algún campo del pedido;
// si no (ilegible, futura, descartada), se copia a observaciones con su título.
export function consumirFechasGuardadas(
  libro: Libro,
  celdas: readonly unknown[],
  cols: MapaColumnasPedidos,
  guardadas: readonly (string | null)[],
  hoy: string,
): void {
  const conjunto = new Set(guardadas.filter((f): f is string => f !== null));
  for (const columna of columnasDeFecha(cols)) {
    if (columna === undefined || !esCeldaFecha(celdas[columna])) continue;
    const { fecha } = parsearFechaExcel(celdas[columna], hoy);
    if (fecha && conjunto.has(fecha)) libro.consumir(columna);
  }
}
