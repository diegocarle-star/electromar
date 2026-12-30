// Funciones puras de recibos: no tocan la base ni el navegador, así que se
// pueden probar solas (ver pruebas/recibos/).

export type TipoRecibo = "mensual" | "aguinaldo" | "otro";

// Un recibo tal como lo ve su dueño. El portal no conoce importes: solo
// de qué período es, desde cuándo está y si ya lo abrió.
export type MiRecibo = {
  id: string;
  periodo: string; // "2026-10-01": siempre el día 1 del mes
  tipo: TipoRecibo;
  disponibleDesde: string | null; // cuándo se publicó
  vistoEn: string | null; // primera vez que lo abrió
};

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

const RE_PERIODO = /^(\d{4})-(\d{2})-01$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Los identificadores de recibo son uuid. Se valida antes de consultar para
// no mandarle a la base cualquier texto que venga en la dirección.
export function esUuid(texto: string): boolean {
  return RE_UUID.test(texto);
}

// "2026-10-01" -> { anio: 2026, mes: 10 }. Devuelve null si no es un período válido.
// Se parte el texto a mano (sin `new Date`) para que no lo corra la zona horaria.
export function partesPeriodo(periodo: string): { anio: number; mes: number } | null {
  const m = RE_PERIODO.exec(periodo);
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  return mes >= 1 && mes <= 12 ? { anio, mes } : null;
}

// "Octubre 2026"
export function etiquetaPeriodo(periodo: string): string {
  const p = partesPeriodo(periodo);
  if (!p) return "Período sin fecha";
  const mes = MESES[p.mes - 1];
  return `${mes[0].toUpperCase()}${mes.slice(1)} ${p.anio}`;
}

export function etiquetaTipo(tipo: TipoRecibo): string {
  return tipo === "aguinaldo" ? "Aguinaldo" : tipo === "otro" ? "Otro" : "Sueldo";
}

// Nombre con el que se descarga. Es neutro a propósito: no lleva el nombre
// de la persona ni el del archivo original.
export function nombreDescarga(periodo: string, tipo: TipoRecibo): string {
  const p = partesPeriodo(periodo);
  const base = tipo === "aguinaldo" ? "aguinaldo" : tipo === "otro" ? "recibo-otro" : "recibo";
  return p ? `${base}-${p.anio}-${String(p.mes).padStart(2, "0")}.pdf` : `${base}.pdf`;
}

// Fecha corta en hora de Argentina: "05/11/2026".
export function fechaCorta(iso: string | null): string {
  if (!iso) return "";
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "";
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(fecha);
}

// Más nuevo arriba. En el mismo mes, el sueldo va antes que el aguinaldo.
const ORDEN_TIPO: Record<TipoRecibo, number> = { mensual: 0, aguinaldo: 1, otro: 2 };
export function ordenarRecibos<T extends { periodo: string; tipo: TipoRecibo }>(recibos: T[]): T[] {
  return [...recibos].sort(
    (a, b) => b.periodo.localeCompare(a.periodo) || ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo],
  );
}

// Historial agrupado por año, el año más nuevo primero.
export function agruparPorAnio<T extends { periodo: string; tipo: TipoRecibo }>(
  recibos: T[],
): { anio: number; recibos: T[] }[] {
  const grupos = new Map<number, T[]>();
  for (const r of ordenarRecibos(recibos)) {
    const anio = partesPeriodo(r.periodo)?.anio ?? 0;
    grupos.set(anio, [...(grupos.get(anio) ?? []), r]);
  }
  return Array.from(grupos, ([anio, lista]) => ({ anio, recibos: lista })).sort((a, b) => b.anio - a.anio);
}

// El recibo que se destaca arriba: el más nuevo que todavía no abrió.
export function reciboNuevo<T extends { periodo: string; tipo: TipoRecibo; vistoEn: string | null }>(
  recibos: T[],
): T | null {
  return ordenarRecibos(recibos).find((r) => r.vistoEn === null) ?? null;
}

// ---------------------------------------------------------------------
// Carga de recibos (liquidación)
// ---------------------------------------------------------------------

export const TIPOS: TipoRecibo[] = ["mensual", "aguinaldo", "otro"];

// Mismo tope que el bucket de Storage y que la base (4 MB).
export const TAMANO_MAXIMO = 4 * 1024 * 1024;

export function esTipo(texto: string): texto is TipoRecibo {
  return (TIPOS as string[]).includes(texto);
}

// (2026, 10) -> "2026-10-01". Devuelve null si el mes o el año no tienen sentido.
export function periodoDesde(anio: number, mes: number): string | null {
  if (!Number.isInteger(anio) || !Number.isInteger(mes)) return null;
  if (anio < 2000 || anio > 2100 || mes < 1 || mes > 12) return null;
  return `${anio}-${String(mes).padStart(2, "0")}-01`;
}

// Ruta del archivo en el bucket: lotes/<id del lote>/<uuid>.pdf
// No lleva el nombre original (puede traer nombre y apellido).
export function rutaArchivo(loteId: number, uuid: string): string {
  return `lotes/${loteId}/${uuid}.pdf`;
}

export function esRutaDeLote(ruta: string, loteId: number): boolean {
  const m = /^lotes\/(\d+)\/([0-9a-f-]{36})\.pdf$/.exec(ruta);
  return Boolean(m) && Number(m![1]) === loteId && esUuid(m![2]);
}

// Nombre del archivo tal como lo eligió liquidación, para mostrarlo en la
// revisión. Se recorta y se le sacan caracteres de control.
export function limpiarNombreArchivo(nombre: string): string {
  const limpio = nombre.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (limpio || "archivo.pdf").slice(0, 200);
}

// Valida un archivo ANTES de subirlo: extensión, tamaño y que los primeros
// bytes sean "%PDF" (la firma de todo PDF; un .exe renombrado no la tiene).
// Devuelve el problema en palabras, o null si está bien.
export function validarPdf(nombre: string, tamano: number, inicio: Uint8Array): string | null {
  if (!/\.pdf$/i.test(nombre.trim())) return "No es un PDF (la extensión tiene que ser .pdf).";
  if (tamano <= 0) return "El archivo está vacío.";
  if (tamano > TAMANO_MAXIMO) return "Pesa más de 4 MB.";
  const firma = [0x25, 0x50, 0x44, 0x46]; // "%PDF"
  if (inicio.length < 4 || firma.some((b, i) => inicio[i] !== b)) {
    return "El archivo dice ser PDF pero por dentro no lo es.";
  }
  return null;
}

// Minúsculas y sin acentos: "Peña García" -> "pena garcia".
export function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

// Sugerencia de a quién pertenece un archivo: si el nombre del archivo (sin
// extensión) empieza con un nombre de usuario, se propone esa persona.
// "laura_octubre.pdf" -> laura. Para no confundir "ana" con "anabel", después
// del usuario tiene que venir un separador o el final. Si hay varias que
// coinciden, gana la más larga ("laura.gomez" antes que "laura").
// Es solo una sugerencia: la pantalla la muestra y se puede cambiar.
export function sugerirEmpleado<T extends { id: string; usuario: string }>(
  nombreArchivo: string,
  empleados: T[],
): T | null {
  const base = normalizar(nombreArchivo).replace(/\.pdf$/, "");
  let mejor: T | null = null;
  for (const e of empleados) {
    const usuario = normalizar(e.usuario);
    if (usuario.length < 3 || !base.startsWith(usuario)) continue;
    const siguiente = base.charAt(usuario.length);
    if (siguiente !== "" && /[a-z0-9]/.test(siguiente)) continue;
    if (!mejor || usuario.length > normalizar(mejor.usuario).length) mejor = e;
  }
  return mejor;
}
