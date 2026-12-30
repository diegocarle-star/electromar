// Lectura de los textos libres de una fila: dónde buscar cotizaciones y frases de
// adjudicación, y clasificación por contenido de facturación vs. entrega al afiliado.
import { constaAvisoAlAfiliado, esTextoFacturacion } from "./entrega";
import type { MapaColumnasPedidos } from "./hojas";
import type { Libro } from "./notas";
import { textoCelda } from "./planilla";

// Columnas con un significado fijo: no se buscan cotizaciones ni frases de adjudicación ahí.
function columnasEstructuradas(cols: MapaColumnasPedidos): Set<number> {
  const campos = [
    cols.afiliado, cols.cuit, cols.cuitTitular, cols.obraSocial, cols.situacionSss, cols.localidad,
    cols.provincia, cols.diagnostico, cols.medicacion, cols.cantidad, cols.laboratorio, cols.operador,
    cols.cantidadAutorizada, cols.fechaRecepcion, cols.fechaMail, cols.fechaPresupuestos,
    cols.envioDrogueria, cols.precioGuia, cols.precioMisValidaciones, cols.fechaCompra,
    cols.facturadoOsyc, cols.informadoOsyc, cols.infoFacturacion, cols.entregaAfiliado,
    cols.medicacionRetirada, cols.montoTotal, cols.plazoPago, cols.viaEnvio,
  ];
  const presupuestos = cols.presupuestos.flatMap((p) => [p.nombre, p.monto ?? undefined]);
  return new Set([...campos, ...presupuestos].filter((c): c is number => c !== undefined));
}

// Celdas de texto de columnas no estructuradas (observaciones, otros presupuestos, columnas
// sin título…), en el orden de la planilla.
export function textosLibres(celdas: readonly unknown[], cols: MapaColumnasPedidos): string[] {
  const fijas = columnasEstructuradas(cols);
  const textos: string[] = [];
  celdas.forEach((celda, i) => {
    if (fijas.has(i) || typeof celda !== "string") return;
    const texto = textoCelda(celda);
    if (texto !== "") textos.push(texto);
  });
  return textos;
}

export type EntregaClasificada = { entrega: string; hayFacturacion: boolean };

// Las columnas "información facturación" y "información de entrega al afiliado" cambiaron de
// título entre versiones de la planilla: se clasifica cada texto por lo que dice. Una factura
// nunca se toma como entrega.
export function clasificarEntrega(celdas: readonly unknown[], cols: MapaColumnasPedidos, libro: Libro): EntregaClasificada {
  const entregas: string[] = [];
  let hayFacturacion = false;
  for (const columna of [cols.infoFacturacion, cols.entregaAfiliado]) {
    if (columna === undefined) continue;
    const texto = textoCelda(celdas[columna]);
    if (texto === "") continue;
    const esFactura = esTextoFacturacion(texto) || (columna === cols.infoFacturacion && !constaAvisoAlAfiliado(texto));
    libro.nota(esFactura ? "Facturación" : "Entrega al afiliado", texto);
    libro.consumir(columna);
    if (esFactura) hayFacturacion = true;
    else entregas.push(texto);
  }
  return { entrega: entregas.join(" "), hayFacturacion };
}
