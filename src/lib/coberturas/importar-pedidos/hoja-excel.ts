// Ajustes sobre una hoja de SheetJS antes de importarla: los porcentajes se entregan como texto,
// las celdas combinadas en vertical repiten textos y fechas hacia abajo y los comentarios de
// celda se conservan. Cero I/O.
import { parsearMontoExcel, serialExcelAFecha } from "./parsear";

type Celda = { t?: string; v?: unknown; w?: string; c?: { t?: string }[] };
type Posicion = { r: number; c: number };
type Rango = { s: Posicion; e: Posicion };

export type Comentarios = Record<number, Record<number, string>>;

const DIRECCION = /^([A-Z]+)(\d+)$/;
const FECHA_CON_FORMATO = /^(?:\d{1,2}[/-](?:\d{1,2}|\p{L}{3,})(?:[/-]\d{2,4})?|\d{4}-\d{2}-\d{2}|\p{L}{3,}-\d{2,4})(?:\s|$)/u;
const PRECIO_EN_TEXTO = /\$\s*\d/;
// Un entero de 11 cifras o más (un CUIT) nunca es un importe válido.
const MINIMO_IDENTIFICADOR = 10_000_000_000;

function posicionDe(direccion: string): Posicion | null {
  const m = DIRECCION.exec(direccion);
  if (!m) return null;
  const columna = [...m[1]].reduce((n, letra) => n * 26 + letra.charCodeAt(0) - 64, 0);
  return { r: Number(m[2]) - 1, c: columna - 1 };
}

const esPorcentaje = (celda: Celda): boolean => celda.t === "n" && typeof celda.w === "string" && celda.w.trim().endsWith("%");

// Textos, fechas y CUIT sí; importes (y cualquier otro número) no: sería contar dos veces la compra.
function sePuedeRepetir(valor: unknown, celda: Celda | undefined): boolean {
  if (typeof valor === "string") return valor.trim() !== "" && !PRECIO_EN_TEXTO.test(valor) && parsearMontoExcel(valor).estado !== "ok";
  if (typeof valor !== "number") return false;
  if (Number.isInteger(valor) && valor >= MINIMO_IDENTIFICADOR) return true;
  return serialExcelAFecha(valor) !== null && FECHA_CON_FORMATO.test(celda?.w?.trim() ?? "");
}

export function ajustarHojaExcel(
  hoja: unknown,
  filas: readonly (readonly unknown[])[],
): { filas: unknown[][]; comentarios: Comentarios } {
  const celdas = (hoja ?? {}) as Record<string, unknown>;
  const origen = posicionDe(String(celdas["!ref"] ?? "A1").split(":")[0]) ?? { r: 0, c: 0 };
  const salida = filas.map((fila) => [...fila]);
  const comentarios: Comentarios = {};
  const conDatos = salida.map((fila) => fila.some((valor) => String(valor ?? "").trim() !== ""));
  const originales = new Map<string, Celda>();

  for (const [direccion, contenido] of Object.entries(celdas)) {
    const posicion = posicionDe(direccion);
    if (!posicion) continue;
    const celda = contenido as Celda;
    const r = posicion.r - origen.r;
    const c = posicion.c - origen.c;
    if (!salida[r]) continue;
    originales.set(`${r},${c}`, celda);
    if (esPorcentaje(celda)) salida[r][c] = celda.w?.trim();
    const texto = (celda.c ?? []).map((comentario) => comentario.t ?? "").join("\n");
    if (texto.trim() !== "") (comentarios[r] ??= {})[c] = texto;
  }

  for (const { s, e } of (celdas["!merges"] ?? []) as Rango[]) {
    const c = s.c - origen.c;
    const desde = s.r - origen.r;
    const valor = salida[desde]?.[c];
    if (!sePuedeRepetir(valor, originales.get(`${desde},${c}`))) continue;
    for (let r = desde + 1; r <= e.r - origen.r; r++) {
      if (conDatos[r] && String(salida[r][c] ?? "") === "") salida[r][c] = valor;
    }
  }
  return { filas: salida, comentarios };
}
