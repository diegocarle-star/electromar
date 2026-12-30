// Registro por persona y mes: función pura, sin "server-only", probada en
// pruebas/inasistencias. Cuenta días corridos del aviso que caen dentro del mes
// (un aviso que cruza de mes se reparte). Las canceladas no cuentan.
import { diasEntre, rangoDelMes } from "./dias";
import type { EstadoInasistencia } from "./tipos";

export type AvisoParaRegistro = {
  perfilId: string;
  perfilNombre: string | null;
  desde: string;
  hasta: string;
  estado: EstadoInasistencia;
};

export type FilaRegistro = {
  perfilId: string;
  nombre: string;
  avisados: number; // avisadas, todavía sin resolver
  justificados: number;
  noJustificados: number;
  total: number;
};

// Días de [desde, hasta] que caen en el mes (0 si no lo toca).
export function diasEnElMes(desde: string, hasta: string, mes: string): number {
  const rango = rangoDelMes(mes);
  if (!rango) return 0;
  const inicio = desde > rango.desde ? desde : rango.desde;
  const fin = hasta < rango.hasta ? hasta : rango.hasta;
  return inicio > fin ? 0 : diasEntre(inicio, fin) + 1;
}

const COLUMNA = { avisada: "avisados", justificada: "justificados", no_justificada: "noJustificados" } as const;

export function registroDelMes(avisos: readonly AvisoParaRegistro[], mes: string): FilaRegistro[] {
  const filas = new Map<string, FilaRegistro>();
  for (const a of avisos) {
    if (a.estado === "cancelada") continue;
    const dias = diasEnElMes(a.desde, a.hasta, mes);
    if (dias === 0) continue;
    const fila = filas.get(a.perfilId) ?? {
      perfilId: a.perfilId,
      nombre: a.perfilNombre ?? "Sin nombre",
      avisados: 0,
      justificados: 0,
      noJustificados: 0,
      total: 0,
    };
    fila[COLUMNA[a.estado]] += dias;
    fila.total += dias;
    filas.set(a.perfilId, fila);
  }
  return [...filas.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

const NOMBRE_MES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
] as const;

// "2026-12" → "diciembre 2026".
export function etiquetaDelMes(mes: string): string {
  const [anio, numero] = mes.split("-");
  return `${NOMBRE_MES[Number(numero) - 1] ?? mes} ${anio}`;
}

// Meses para el selector: de `atras` meses antes de hoy a `adelante` después, el más nuevo primero.
// `incluir` suma un mes elegido por URL que quede fuera del rango.
export function mesesParaSelector(hoy: string, atras: number, adelante: number, incluir?: string) {
  const [anio, mes] = hoy.split("-").map(Number);
  const lista: string[] = [];
  for (let k = adelante; k >= -atras; k--) {
    const total = anio * 12 + (mes - 1) + k;
    lista.push(`${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`);
  }
  if (incluir && rangoDelMes(incluir) && !lista.includes(incluir)) lista.push(incluir);
  return lista.sort().reverse().map((valor) => ({ valor, etiqueta: etiquetaDelMes(valor) }));
}
