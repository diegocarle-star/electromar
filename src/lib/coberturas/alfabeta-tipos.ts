// Tipos y helpers puros de Alfa Beta compartidos entre servidor y navegador.
// SIN "server-only": seguro para componentes cliente y pruebas unitarias.
import type { UnidadConcentracion, UnidadDosis } from "./dosis";

export type ProductoAlfaBeta = {
  nroRegistro: number;
  troquel: string | null;
  codBarra: string | null;
  nombreComercial: string;
  presentacion: string | null;
  laboratorio: string | null;
  monodrogaTexto: string | null;
  drogasTexto: string | null;
  potencia: string | null;
  unidadPotencia: string | null;
  forma: string | null;
  via: string | null;
  unidades: number | null;
  precioSugerido: number | null;
  fechaVigencia: string | null;
  heladera: boolean;
  activo: boolean;
};

export type CorridaAlfaBeta = {
  id: number;
  origen: "cron" | "manual_remoto" | "manual_archivo";
  estado: "en_curso" | "ok" | "sin_cambios" | "error";
  edicionManual: number | null;
  alfabetaId: number | null;
  tipoCatalogo: "mensual" | "diario" | "mixto" | null;
  nombreArchivo: string | null;
  productosProcesados: number;
  monodrogasProcesadas: number;
  drogasPrecioActualizado: number;
  iniciadoEn: string;
  finalizadoEn: string | null;
  errorCodigo: string | null;
};

export type ResumenAlfaBeta = {
  totalProductos: number;
  productosActivos: number;
  totalMonodrogas: number;
  totalPrincipios: number;
  vinculadasSur: number;
  ultimaEdicionMensual: number | null;
  ultimaSync: CorridaAlfaBeta | null;
  historial: CorridaAlfaBeta[];
};

export function drogaPreferidaAlfaBeta(p: ProductoAlfaBeta): string {
  return (p.drogasTexto || p.monodrogaTexto || p.nombreComercial).trim();
}

export type SugerenciaEnvaseAlfaBeta = {
  envaseCantidad: string;
  envaseUnidad: UnidadDosis | "";
  concentracionValor: string;
  concentracionUnidad: UnidadConcentracion | "";
};

function normalizarNumeroTexto(s: string | null | undefined): string {
  if (!s) return "";
  const limpio = s.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(limpio)) return "";
  const n = Number(limpio);
  if (!Number.isFinite(n) || n <= 0) return "";
  return String(n).replace(".", ",");
}

export function sugerirEnvaseDesdeAlfaBeta(p: ProductoAlfaBeta): SugerenciaEnvaseAlfaBeta {
  let envaseUnidad: UnidadDosis | "" = "";
  const forma = (p.forma ?? "").toLowerCase();
  const pres = (p.presentacion ?? "").toLowerCase();

  if (p.unidades && p.unidades > 0) {
    if (/(comprim|c[aá]psul|grage|tableta)/.test(forma) || /\b(comp|c[aá]ps|tab)\b/.test(pres)) {
      envaseUnidad = "comprimidos";
    } else if (/(jarabe|soluci[oó]n oral|suspensi[oó]n oral|gotas)/.test(forma)) {
      envaseUnidad = "ml";
    } else if (p.unidades > 1) {
      envaseUnidad = "unidades";
    }
  }

  let concentracionValor = normalizarNumeroTexto(p.potencia);
  let concentracionUnidad: UnidadConcentracion | "" = "";
  const uPot = (p.unidadPotencia ?? "").toLowerCase().trim();
  if (concentracionValor) {
    if (uPot === "mg") concentracionUnidad = "mg";
    else if (uPot === "mcg" || uPot === "ug" || uPot === "µg" || uPot === "μg") concentracionUnidad = "mcg";
    else if (uPot === "g" || uPot === "gr") concentracionUnidad = "g";
    else if (/^ui\s*\/\s*ml$/.test(uPot)) concentracionUnidad = "ui_ml";
    else concentracionValor = "";
  }

  return {
    envaseCantidad: envaseUnidad && p.unidades && p.unidades > 0 ? String(p.unidades) : "",
    envaseUnidad,
    concentracionValor,
    concentracionUnidad,
  };
}

export const ERRORES_ALFABETA: Record<string, string> = {
  alfabeta_invalido: "El número de registro de Alfa Beta no es válido.",
  alfabeta_no_encontrado: "No encontramos ese registro en el catálogo de Alfa Beta.",
};

export function codigoErrorAlfaBeta(mensaje: string): string | null {
  for (const k of Object.keys(ERRORES_ALFABETA)) {
    if (mensaje.includes(k)) return k;
  }
  return null;
}
