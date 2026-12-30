import type {
  PayloadImportacionAranceles,
  RegionArancel,
  TipoOrigenArancel,
} from "./tipos";

const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

const REGIONES_VALIDAS: ReadonlySet<string> = new Set<RegionArancel>([
  "AMBA",
  "CORDOBA",
  "MENDOZA",
]);

const ORIGENES_VALIDOS: ReadonlySet<string> = new Set<TipoOrigenArancel>([
  "excel",
  "pdf",
  "docx",
  "manual",
]);

/** "2026-09" o "2026-09-01" -> "Septiembre 2026" */
export function formatearPeriodo(periodo: string | null | undefined): string {
  if (!periodo) return "—";
  const m = String(periodo).match(/^(\d{4})-(\d{2})/);
  if (!m) return String(periodo);
  const anio = m[1];
  const mesIdx = Number(m[2]) - 1;
  if (mesIdx < 0 || mesIdx > 11) return String(periodo);
  return `${MESES[mesIdx]} ${anio}`;
}

/** "2026-12-28" -> "28/12/2026" */
export function formatearFechaAr(fechaIso: string | null | undefined): string {
  if (!fechaIso) return "—";
  const m = String(fechaIso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(fechaIso);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/** 22385.5 -> "$ 22.385,50" */
export function formatearMonedaAr(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return "—";
  const num = Number(valor);
  return (
    "$ " +
    num.toLocaleString("es-AR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

/** Normaliza texto para filtrar selectores locales (sin tildes, minúsculas). */
export function normalizarFiltro(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Valida el JSON de importación generado por extraer_aranceles.py. */
export function validarPayloadImportacion(
  raw: unknown
): { ok: true; data: PayloadImportacionAranceles } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "El archivo no contiene un objeto JSON válido." };
  }
  const obj = raw as Record<string, unknown>;
  const meta = obj.metadata;
  if (!meta || typeof meta !== "object") {
    return { ok: false, error: "Falta el bloque metadata en el JSON." };
  }
  const fechaCorte = (meta as Record<string, unknown>).fecha_corte;
  if (typeof fechaCorte !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fechaCorte)) {
    return { ok: false, error: "metadata.fecha_corte debe tener formato YYYY-MM-DD." };
  }
  const convenios = obj.convenios;
  if (!Array.isArray(convenios) || convenios.length === 0) {
    return { ok: false, error: "La lista convenios está vacía o no existe." };
  }

  for (let i = 0; i < convenios.length; i++) {
    const c = convenios[i];
    if (!c || typeof c !== "object") {
      return { ok: false, error: `Convenio en posición ${i + 1} inválido.` };
    }
    const co = c as Record<string, unknown>;
    if (typeof co.nombre !== "string" || co.nombre.trim().length === 0) {
      return { ok: false, error: `Convenio en posición ${i + 1} sin nombre.` };
    }
    if (typeof co.region !== "string" || !REGIONES_VALIDAS.has(co.region.toUpperCase())) {
      return { ok: false, error: `Convenio "${co.nombre}" con región inválida.` };
    }
    if (!Array.isArray(co.vigencias)) {
      return { ok: false, error: `Convenio "${co.nombre}" sin lista de vigencias.` };
    }
    for (const v of co.vigencias) {
      if (!v || typeof v !== "object") {
        return { ok: false, error: `Vigencia inválida en "${co.nombre}".` };
      }
      const vo = v as Record<string, unknown>;
      if (typeof vo.periodo !== "string" || !/^\d{4}-\d{2}(-\d{2})?$/.test(vo.periodo)) {
        return { ok: false, error: `Período inválido en "${co.nombre}".` };
      }
      if (typeof vo.tipo_origen !== "string" || !ORIGENES_VALIDOS.has(vo.tipo_origen.toLowerCase())) {
        return { ok: false, error: `Tipo de origen inválido en "${co.nombre}".` };
      }
      if (!Array.isArray(vo.items)) {
        return { ok: false, error: `Falta lista de items en "${co.nombre}" (${vo.periodo}).` };
      }
    }
  }

  return { ok: true, data: raw as PayloadImportacionAranceles };
}

/** Parte una lista de ítems en lotes más chicos para no superar el límite de 1 MB por Server Action. */
export function partirEnLotes<T>(items: T[], tamano: number): T[][] {
  const res: T[][] = [];
  const step = Math.max(1, tamano);
  for (let i = 0; i < items.length; i += step) {
    res.push(items.slice(i, i + step));
  }
  return res;
}
