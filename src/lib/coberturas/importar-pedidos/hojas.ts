// Reconocimiento de las 6 hojas del Excel de cotizaciones y ubicación tolerante
// de columnas (maneja typos reales como AFILIADOF y las columnas propias de RICHARDET).
import { celdaATexto, clave } from "../importar/texto";
import type { Circuito } from "../textos";
import type { TipoHojaPedidos } from "./tipos";

const HOJAS: Record<string, TipoHojaPedidos> = {
  "EN PROCESO PEDIDOS": "en_proceso",
  "AUTORIZ DISPENSA": "autoriz_dispensa",
  "OK DISPENSA - CIERRE": "ok_cierre",
  RICHARDET: "richardet",
  "OSYC - EC": "osyc_ec",
  "BIENESTAR SALUD": "bienestar",
};

export const CIRCUITO_DE_HOJA: Record<TipoHojaPedidos, Circuito> = {
  en_proceso: "estandar",
  autoriz_dispensa: "estandar",
  ok_cierre: "estandar",
  richardet: "richardet",
  osyc_ec: "osyc_ec",
  bienestar: "bienestar",
};

export function tipoDeHojaPedidos(nombre: string): TipoHojaPedidos | null {
  return HOJAS[clave(nombre)] ?? null;
}

export type ColumnaPresupuesto = { nombre: number; monto: number | null };

export type MapaColumnasPedidos = {
  filaEncabezado: number;
  afiliado: number;
  cuit: number;
  cuitTitular?: number;
  obraSocial?: number;
  situacionSss?: number;
  localidad?: number;
  provincia?: number;
  diagnostico?: number;
  medicacion: number;
  cantidad?: number;
  laboratorio?: number;
  operador?: number;
  cantidadAutorizada?: number;
  fechaRecepcion?: number;
  fechaMail?: number;
  fechaPresupuestos?: number;
  envioDrogueria?: number;
  presupuestos: ColumnaPresupuesto[];
  precioGuia?: number;
  precioMisValidaciones?: number;
  fechaCompra?: number;
  observaciones?: number;
  dispensaInformada?: number;
  informadoCoberturas?: number;
  infoFacturacion?: number;
  facturadoOsyc?: number;
  informadoOsyc?: number;
  entregaAfiliado?: number;
  medicacionRetirada?: number;
  estadoActual?: number;
  aclaraciones?: number;
  autorizaCompra?: number;
  autorizaPresupuesto?: number;
  montoTotal?: number;
  plazoPago?: number;
  otrosPresupuestos?: number;
  viaEnvio?: number;
};

const FILAS_BUSQUEDA_ENCABEZADO = 5;

export function ubicarColumnasPedidos(filas: readonly (readonly unknown[])[]): MapaColumnasPedidos | null {
  const tope = Math.min(filas.length, FILAS_BUSQUEDA_ENCABEZADO);
  for (let i = 0; i < tope; i++) {
    const enc = filas[i].map((c) => clave(celdaATexto(c)));
    const afiliado = enc.findIndex((h) => h === "AFILIADO" || h === "AFILIADOF");
    const cuit = enc.findIndex((h) => (h.includes("CUIT") || h.includes("CUIL")) && !h.includes("TITULAR"));
    const medicacion = enc.findIndex((h) => h.startsWith("MEDICAMENTO") || h.startsWith("MEDICACION"));
    if (afiliado < 0 || cuit < 0 || medicacion < 0) continue;

    const findIdx = (pred: (h: string) => boolean): number | undefined => {
      const idx = enc.findIndex(pred);
      return idx >= 0 ? idx : undefined;
    };

    const mails = enc.map((h, idx) => (h.includes("FECHA MAIL") ? idx : -1)).filter((x) => x >= 0);
    const fechaMail = mails[0];
    let fechaPresupuestos = findIdx((h) => h.includes("FECHA ENVIO PRESUP"));
    if (fechaPresupuestos === undefined && mails.length > 1) fechaPresupuestos = mails[1];

    const presupuestos: ColumnaPresupuesto[] = [];
    enc.forEach((h, idx) => {
      if (/^(PRESUPUESTO|VALOR REFERENCIAL)\s*[123]$/.test(h)) {
        const sig = enc[idx + 1] === "MONTO" ? idx + 1 : null;
        presupuestos.push({ nombre: idx, monto: sig });
      }
    });

    return {
      filaEncabezado: i,
      afiliado,
      cuit,
      cuitTitular: findIdx((h) => h.includes("TITULAR") && (h.includes("CUIT") || h.includes("CUIL"))),
      obraSocial: findIdx((h) => h === "OBRA SOCIAL"),
      situacionSss: findIdx((h) => h.startsWith("SSS")),
      localidad: findIdx((h) => h === "LOCALIDAD"),
      provincia: findIdx((h) => h === "PROVINCIA"),
      diagnostico: findIdx((h) => h === "DIAGNOSTICO"),
      medicacion,
      cantidad: findIdx((h) => h === "CANTIDAD"),
      laboratorio: findIdx((h) => h.includes("LABORATORIO")),
      operador: findIdx((h) => h === "OPERADOR"),
      cantidadAutorizada: findIdx((h) => h.startsWith("CANTIDAD AUTORIZADA") || h === "AUTORIZADO AUDITORIA"),
      fechaRecepcion: findIdx((h) => h.includes("RECEP")),
      fechaMail,
      fechaPresupuestos,
      envioDrogueria: findIdx((h) => h.includes("ENVIO DROGUERIA")),
      presupuestos,
      precioGuia: findIdx((h) => h.includes("PRECIO GUIA")),
      precioMisValidaciones: findIdx((h) => h.includes("MIS VALID")),
      fechaCompra: findIdx((h) => h === "FECHA DE COMPRA" || h === "FECHA DE ENVIO"),
      observaciones: findIdx((h) => h === "OBSERVACIONES"),
      dispensaInformada: findIdx((h) => h.includes("DISPENSA INFORMADA")),
      informadoCoberturas: findIdx((h) => h.includes("INFORMADO A DPTO")),
      infoFacturacion: findIdx((h) => h === "INFORMACION FACTURACION"),
      facturadoOsyc: findIdx((h) => h.includes("FACTURADO A OSYC")),
      informadoOsyc: findIdx((h) => h.includes("INFORMADO POR MAIL A OSYC")),
      entregaAfiliado: findIdx((h) => h.includes("ENTREGA AL AFILIADO")),
      medicacionRetirada: findIdx((h) => h.includes("MEDICACION RETIRADA")),
      estadoActual: findIdx((h) => h === "ESTADO ACTUAL"),
      aclaraciones: findIdx((h) => h === "ACLARACIONES"),
      autorizaCompra: findIdx((h) => h === "AUTORIZA COMPRA"),
      autorizaPresupuesto: findIdx((h) => h === "AUTORIZA PRESUPUESTO"),
      montoTotal: findIdx((h) => h === "MONTO TOTAL"),
      plazoPago: findIdx((h) => h === "PLAZO PAGO"),
      otrosPresupuestos: findIdx((h) => h === "OTROS PRESUPUESTOS"),
      viaEnvio: findIdx((h) => h.includes("VIA DE ENVIO")),
    };
  }
  return null;
}
