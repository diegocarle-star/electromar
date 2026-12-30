// Ítems de un pedido a partir de la fila: uno por línea del comentario de la medicación, uno por
// medicamento cuando la celda trae varios sin ambigüedad, o uno solo con lo que dice la celda.
import { acotar, clave, compactar } from "../importar/texto";
import { LIMITES, largo } from "../validar";
import { leerAuditoria, leerCantidad, type Auditoria } from "./cantidades";
import { lineasDeComentario } from "./comentarios";
import type { Medicacion } from "./fila-identidad";
import type { MapaColumnasPedidos } from "./hojas";
import type { Libro } from "./notas";
import { recortarTextoLinea } from "./parsear";
import { mostrarCelda, textoCelda } from "./planilla";
import { TEXTOS_ITEMS } from "./textos";
import type { ItemPedidoImportable, TipoProblemaPedido } from "./tipos";

export const MAX_ITEMS_IMPORTADOS = 30;
const MAX_LABORATORIO = 120;
const MAX_CANTIDAD_TEXTO = 200;
const REMITE = /COMENT|DETALLE/;
const VINETA = /^(?:\*\)|\*|-|•)\s*/;
// "3 Droga…" son 3 envases; "30 mg…" o "28 comp…" son la dosis o la presentación.
const CUENTAS_EN_LINEA = [/^(\d+) (?!(?:mg|mcg|ug|g|grs?|gramos?|m[il]\w*gramos?|ml|mililitros?|cc|ui|iu|unidades internacionales|comp\w*|caps?\w*|hs?|horas?|d[ií]as?|semanas?|mes|meses)(?!\p{L}))\p{L}+(?=\s|$|[.,;:)])/iu, /\(\s*(\d+)\s*env/i, /\(\s*x\s*(\d+)\s*unidad/i, /\(\s*(\d+)\s*cajas?\s*\)/i];
const VARIOS_LABORATORIOS = /[/+;]| - /;

export type ComentariosFila = Readonly<Record<number, string>>;

export type EntradaItems = {
  celdas: readonly unknown[];
  cols: MapaColumnasPedidos;
  libro: Libro;
  med: Medicacion;
  comentarios: ComentariosFila;
  avisar: (t: TipoProblemaPedido) => void;
};

export type ItemsDeFila = {
  items: ItemPedidoImportable[];
  cobertura: string | null;
  detalleAusente: boolean;
  // El comentario de la medicación ya quedó convertido en ítems.
  comentarioUsado: boolean;
};

const celdaDe = (e: EntradaItems, idx: number | undefined): unknown => (idx === undefined ? undefined : e.celdas[idx]);
const comentarioDe = (e: EntradaItems, idx: number | undefined): string[] => (idx === undefined ? [] : lineasDeComentario(e.comentarios[idx]));

function nuevoItem(descripcion: string, cantidad: number | null, texto: string | null, laboratorio: string | null): ItemPedidoImportable {
  return { descripcion, cantidad: cantidad ?? 1, cantidad_texto: texto, cantidad_autorizada: null, laboratorio, aplica_sur: false };
}

function textoAcotado(e: EntradaItems, etiqueta: string, texto: string | null, max: number): string | null {
  if (texto === null) return null;
  const r = acotar(texto, max);
  if (r.recortado) {
    e.libro.nota(etiqueta, texto);
    e.avisar("texto_largo");
  }
  return r.texto;
}

function cantidadDeLinea(linea: string): number | null {
  for (const patron of CUENTAS_EN_LINEA) {
    const n = Number(patron.exec(linea)?.[1] ?? 0);
    if (n > 0 && n <= 10000) return n;
  }
  return null;
}

function itemsDeComentario(e: EntradaItems, lineas: readonly string[], laboratorio: string | null): ItemPedidoImportable[] {
  const items: ItemPedidoImportable[] = [];
  for (const linea of lineas) {
    const descripcion = compactar(linea.replace(VINETA, ""));
    if (largo(descripcion) < LIMITES.descripcionMin || items.length >= MAX_ITEMS_IMPORTADOS) {
      e.libro.nota(TEXTOS_ITEMS.comentarioMedicacion, linea);
      if (items.length >= MAX_ITEMS_IMPORTADOS) e.avisar("texto_largo");
      continue;
    }
    const cantidad = cantidadDeLinea(descripcion);
    const corta = textoAcotado(e, TEXTOS_ITEMS.comentarioMedicacion, descripcion, LIMITES.descripcionMax) ?? descripcion;
    items.push(nuevoItem(corta, cantidad, cantidad === null ? TEXTOS_ITEMS.verDetalle : null, laboratorio));
  }
  return items;
}

// Solo se separa si medicación y cantidad tienen la misma cantidad de partes (2 o más) y cada
// parte de la medicación parece un nombre. Ante la duda, no se inventan separaciones.
function itemsSeparados(e: EntradaItems, laboratorio: string | null): ItemPedidoImportable[] | null {
  const medicamentos = textoCelda(celdaDe(e, e.cols.medicacion)).split(/\s*[/+]\s*|\s+-\s+/);
  const cantidades = textoCelda(celdaDe(e, e.cols.cantidad)).split(/\s*[/-]\s*/);
  const sonNombres = medicamentos.every((m) => /^\p{L}/u.test(m) && /\p{L}{4,}/u.test(m));
  if (medicamentos.length < 2 || medicamentos.length !== cantidades.length || !sonNombres || cantidades.includes("")) return null;
  if (medicamentos.length > MAX_ITEMS_IMPORTADOS) return null;
  return medicamentos.map((medicamento, i) => {
    const { cantidad, texto } = leerCantidad(cantidades[i]);
    const corta = textoAcotado(e, TEXTOS_ITEMS.medicacionCompleta, medicamento, LIMITES.descripcionMax) ?? medicamento;
    return nuevoItem(corta, cantidad, textoAcotado(e, TEXTOS_ITEMS.cantidad, texto, MAX_CANTIDAD_TEXTO), laboratorio);
  });
}

function itemDeCelda(e: EntradaItems, aut: Auditoria, detalleAusente: boolean, laboratorio: string | null): ItemPedidoImportable {
  const celda = celdaDe(e, e.cols.cantidad);
  const leida = leerCantidad(celda);
  const vacia = textoCelda(celda) === "";
  const cantidad = leida.cantidad ?? (vacia ? aut.cantidadAutorizada : null);
  if (detalleAusente) {
    e.libro.nota(TEXTOS_ITEMS.cantidad, mostrarCelda(celda ?? ""));
    return nuevoItem(e.med.texto, cantidad, TEXTOS_ITEMS.sinDetalle, laboratorio);
  }
  const texto = vacia && cantidad === null ? TEXTOS_ITEMS.sinCantidad : textoAcotado(e, TEXTOS_ITEMS.cantidad, leida.texto, MAX_CANTIDAD_TEXTO);
  return nuevoItem(e.med.texto, cantidad, texto, laboratorio);
}

// Varios ítems: el laboratorio va en todos solo si es uno; la cantidad autorizada no se reparte.
function armarVarios(e: EntradaItems, aut: Auditoria, lineas: readonly string[], laboratorio: string | null) {
  const unico = laboratorio !== null && VARIOS_LABORATORIOS.test(laboratorio) ? null : laboratorio;
  const porComentario = lineas.length > 0;
  const items = porComentario ? itemsDeComentario(e, lineas, unico) : itemsSeparados(e, unico);
  if (!items || items.length === 0) return null;
  if (laboratorio !== unico) e.libro.nota(TEXTOS_ITEMS.laboratorio, laboratorio);
  if (items.length === 1) items[0].cantidad_autorizada = aut.cantidadAutorizada;
  else if (aut.cantidadAutorizada !== null) e.libro.nota(TEXTOS_ITEMS.autorizado, String(aut.cantidadAutorizada));
  if (porComentario) {
    e.libro.nota(TEXTOS_ITEMS.medicacionEnPlanilla, textoCelda(celdaDe(e, e.cols.medicacion)));
    e.libro.nota(TEXTOS_ITEMS.cantidad, mostrarCelda(celdaDe(e, e.cols.cantidad) ?? ""));
  }
  return items;
}

function leerLaboratorio(e: EntradaItems): string | null {
  if (e.cols.laboratorio === undefined) return null;
  const lab = recortarTextoLinea(e.celdas[e.cols.laboratorio], MAX_LABORATORIO);
  if (lab.recortado) e.libro.nota(TEXTOS_ITEMS.laboratorio, lab.original);
  return lab.texto;
}

export function leerItems(e: EntradaItems): ItemsDeFila {
  const { cols, libro, med } = e;
  const aut = leerAuditoria(celdaDe(e, cols.cantidadAutorizada));
  libro.nota(TEXTOS_ITEMS.autorizado, aut.nota);
  const laboratorio = leerLaboratorio(e);
  libro.consumir(cols.cantidad, cols.cantidadAutorizada, cols.laboratorio);

  const enMedicacion = comentarioDe(e, cols.medicacion);
  const lineas = enMedicacion.length > 0 ? enMedicacion : comentarioDe(e, cols.cantidad);
  const remite = [cols.medicacion, cols.cantidad].some((c) => REMITE.test(clave(textoCelda(celdaDe(e, c)))));
  const porComentario = lineas.length >= 2 || (remite && lineas.length === 1);
  const detalleAusente = remite && lineas.length === 0 && comentarioDe(e, cols.cantidadAutorizada).length === 0;
  const separable = lineas.length === 0 && !detalleAusente && !med.inferida;

  const varios = porComentario || separable ? armarVarios(e, aut, porComentario ? lineas : [], laboratorio) : null;
  const base = { cobertura: aut.cobertura, detalleAusente, comentarioUsado: porComentario && varios !== null };
  if (varios) return { ...base, items: varios };

  if (med.recortada && med.original) libro.nota(TEXTOS_ITEMS.medicacionCompleta, med.original);
  const item = itemDeCelda(e, aut, detalleAusente, laboratorio);
  return { ...base, items: [{ ...item, cantidad_autorizada: aut.cantidadAutorizada }] };
}
