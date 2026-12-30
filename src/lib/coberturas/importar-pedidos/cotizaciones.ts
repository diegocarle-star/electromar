// Cotizaciones de las columnas PRESUPUESTO / VALOR REFERENCIAL 1-3 de una fila.
import { clave } from "../importar/texto";
import { normalizarDrogueria } from "./droguerias";
import type { MapaColumnasPedidos } from "./hojas";
import type { Libro } from "./notas";
import { unirNotas } from "./notas";
import { parsearMontoExcel } from "./parsear";
import { textoCelda } from "./planilla";
import type { CotizacionImportable, TipoProblemaPedido } from "./tipos";

export const MAX_COTIZACIONES = 10;
const MAX_OBSERVACIONES_COT = 500;

// Por convención PRESUPUESTO 1 es la ganadora. Si tiene droguería y no importe (y no dice que no
// cotiza), devuelve su nombre: no hay que adjudicarle a la siguiente.
export function drogueriaUnoSinImporte(celdas: readonly unknown[], cols: MapaColumnasPedidos): string | null {
  const uno = cols.presupuestos[0];
  if (!uno || uno.monto === null) return null;
  const dro = normalizarDrogueria(celdas[uno.nombre]);
  if (dro.tipo !== "ok" || /NO\s*COTIZ|S\/C|SIN\s*STOCK/.test(clave(textoCelda(celdas[uno.nombre])))) return null;
  const { estado } = parsearMontoExcel(celdas[uno.monto]);
  return estado === "vacio" || estado === "invalido" ? dro.nombre : null;
}

export function agregarCotizaciones(
  celdas: readonly unknown[],
  cols: MapaColumnasPedidos,
  libro: Libro,
  avisar: (t: TipoProblemaPedido) => void,
): CotizacionImportable[] {
  const lista: CotizacionImportable[] = [];
  const usadas = new Set<string>();

  for (const p of cols.presupuestos) {
    const dro = normalizarDrogueria(celdas[p.nombre]);
    if (dro.tipo === "vacia") continue;

    const rawMonto = p.monto !== null ? celdas[p.monto] : undefined;
    const monto = parsearMontoExcel(rawMonto);
    const nombreRaw = textoCelda(celdas[p.nombre]);
    const consumirPar = () => libro.consumir(p.nombre, p.monto ?? undefined);

    if (dro.tipo === "no_cotiza") {
      if (monto.estado === "ok") {
        libro.nota("", `Presupuesto (${nombreRaw}): ${monto.valor}`);
        consumirPar();
      }
      continue;
    }
    if (dro.tipo === "nota") {
      libro.nota("", monto.estado === "ok" ? `${dro.texto}: $${monto.valor}` : dro.texto);
      libro.consumir(p.nombre);
      if (monto.estado === "ok") libro.consumir(p.monto ?? undefined);
      continue;
    }

    if (dro.recortada) avisar("texto_largo");
    if (monto.estado === "invalido") avisar("monto_ilegible");

    let estado = monto.estado === "ok" ? dro.estado : ("no_cotiza" as const);
    const importe = monto.estado === "ok" ? monto.valor : null;
    const obsCot: string[] = [];
    if (dro.nota) obsCot.push(dro.nota);
    if (monto.estado === "invalido") obsCot.push(`Monto en planilla: ${textoCelda(rawMonto)}`);

    const kMarca = `${clave(dro.nombre)}|marca`;
    const kAlt = `${clave(dro.nombre)}|alternativo`;
    let tipoOferta: "marca" | "alternativo" = dro.tipoOferta;
    if (usadas.has(`${clave(dro.nombre)}|${tipoOferta}`)) {
      avisar("drogueria_duplicada");
      if (tipoOferta === "marca" && !usadas.has(kAlt)) {
        tipoOferta = "alternativo";
      } else if (tipoOferta === "alternativo" && !usadas.has(kMarca)) {
        tipoOferta = "marca";
      } else {
        libro.nota("", `Otra oferta ${dro.nombre}: ${importe ?? "sin monto"}`);
        consumirPar();
        continue;
      }
    }
    usadas.add(`${clave(dro.nombre)}|${tipoOferta}`);
    const obsUnida = unirNotas(obsCot, MAX_OBSERVACIONES_COT);
    if (obsUnida.recortado) avisar("texto_largo");

    if (estado !== "no_cotiza" && importe === null) estado = "no_cotiza";
    consumirPar();
    lista.push({ drogueria: dro.nombre, estado, tipo_oferta: tipoOferta, importe, observaciones: obsUnida.texto });
  }
  return lista;
}
