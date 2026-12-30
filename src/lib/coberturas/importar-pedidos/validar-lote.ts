// Valida un lote de pedidos antes de llamar a cob_importar_pedidos:
// claves exactas, tipos y largos iguales a los de Postgres.
import { ESTADOS_COTIZACION, ESTADOS_PEDIDO, TIPOS_OFERTA } from "../estados";
import { TOPE_LOTE_BASE } from "../importar/lotes";
import { CIRCUITOS } from "../textos";
import { LIMITES } from "../validar";

const CLAVES_PEDIDO = [
  "importacion_clave", "dni", "afiliado", "circuito", "estado", "situacion_sss",
  "fecha_recepcion", "fecha_pedido_droguerias", "fecha_presupuestos",
  "fecha_autorizacion", "fecha_dispensa", "autorizado_por_texto", "exige_marca",
  "precio_guia", "precio_mis_validaciones", "monto_adjudicado",
  "cotizacion_adjudicada_indice", "motivo_eleccion", "lugar_entrega",
  "informado_coberturas", "factura_recibida", "observaciones", "item", "cotizaciones",
] as const;
const CLAVES_PEDIDO_OPCIONALES = ["cobertura_auditoria", "motivo_anulacion", "items_adicionales"] as const;
const MAX_ITEMS_ADICIONALES = 29;

const CLAVES_AFILIADO = [
  "cuil", "cuil_titular", "apellido_nombre", "es_confidencial", "codigo_confidencial",
  "obra_social", "plan", "provincia", "localidad", "circuito", "activo",
] as const;

const CLAVES_ITEM = ["descripcion", "cantidad", "cantidad_autorizada", "laboratorio", "aplica_sur"] as const;
const CLAVES_ITEM_OPCIONALES = ["cantidad_texto"] as const;
const CLAVES_COTIZACION = ["drogueria", "estado", "tipo_oferta", "importe", "observaciones"] as const;

const PATRON_DNI = /^[1-9][0-9]{6,7}$/;
const PATRON_FECHA = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const PATRON_UNA_LINEA = /^[^\r\n]*$/;

type Obj = Record<string, unknown>;
const esObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const clavesExactas = (o: Obj, claves: readonly string[], opcionales: readonly string[] = []) =>
  claves.every((c) => c in o) && Object.keys(o).every((k) => claves.includes(k) || opcionales.includes(k));
const esTxt = (v: unknown, max: number, unaLinea = true): boolean =>
  typeof v === "string" && v.length <= max && (!unaLinea || PATRON_UNA_LINEA.test(v));
const esTxtONulo = (v: unknown, max: number, unaLinea = true): boolean => v === null || esTxt(v, max, unaLinea);
const esFechaONula = (v: unknown): boolean => v === null || (typeof v === "string" && PATRON_FECHA.test(v));
const esUnoDe = (v: unknown, lista: readonly string[]): boolean => typeof v === "string" && lista.includes(v);
const esMontoPosONulo = (v: unknown): boolean =>
  v === null || (typeof v === "number" && Number.isFinite(v) && v > 0 && v < 10_000_000_000);
const esCantValida = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 10000;

function esAfiliadoMin(v: unknown): boolean {
  if (!esObj(v) || !clavesExactas(v, CLAVES_AFILIADO)) return false;
  return (
    esTxtONulo(v.cuil, 20) &&
    esTxtONulo(v.cuil_titular, 20) &&
    esTxt(v.apellido_nombre, LIMITES.nombreAfiliadoMax) &&
    v.apellido_nombre !== "" &&
    typeof v.es_confidencial === "boolean" &&
    esTxtONulo(v.codigo_confidencial, LIMITES.codigoMax) &&
    esTxtONulo(v.obra_social, 80) &&
    esTxtONulo(v.plan, LIMITES.planMax) &&
    esTxtONulo(v.provincia, LIMITES.provinciaMax) &&
    esTxtONulo(v.localidad, LIMITES.localidadMax) &&
    esUnoDe(v.circuito, CIRCUITOS) &&
    typeof v.activo === "boolean"
  );
}

function esItem(v: unknown): boolean {
  if (!esObj(v) || !clavesExactas(v, CLAVES_ITEM, CLAVES_ITEM_OPCIONALES)) return false;
  return (
    esTxt(v.descripcion, LIMITES.descripcionMax) &&
    (v.descripcion as string).length >= LIMITES.descripcionMin &&
    esCantValida(v.cantidad) &&
    (v.cantidad_autorizada === null || esCantValida(v.cantidad_autorizada)) &&
    esTxtONulo(v.laboratorio, 120) &&
    esTxtONulo(v.cantidad_texto ?? null, 200) &&
    typeof v.aplica_sur === "boolean"
  );
}

const esListaDeItems = (v: unknown): boolean =>
  v === undefined || (Array.isArray(v) && v.length <= MAX_ITEMS_ADICIONALES && v.every(esItem));

// "anulado" solo con motivo, y motivo solo en los anulados.
const anulacionCoherente = (v: Obj): boolean => {
  const motivo = v.motivo_anulacion ?? null;
  if (v.estado !== "anulado") return motivo === null;
  return esTxt(motivo, 500, false) && (motivo as string).trim() !== "" && v.fecha_dispensa === null;
};

const ESTADOS_CON_ADJUDICACION = new Set(["adjudicado", "disponible", "dispensado"]);

function esCotizacion(v: unknown): boolean {
  if (!esObj(v) || !clavesExactas(v, CLAVES_COTIZACION)) return false;
  const importeValido =
    v.estado === "no_cotiza"
      ? v.importe === null
      : typeof v.importe === "number" && Number.isFinite(v.importe) && v.importe > 0 && v.importe < 10_000_000_000;
  return (
    esTxt(v.drogueria, 80) &&
    (v.drogueria as string).length >= 2 &&
    esUnoDe(v.estado, ESTADOS_COTIZACION) &&
    esUnoDe(v.tipo_oferta, TIPOS_OFERTA) &&
    importeValido &&
    esTxtONulo(v.observaciones, 500, false)
  );
}

function esPedidoImportable(v: unknown): boolean {
  if (!esObj(v) || !clavesExactas(v, CLAVES_PEDIDO, CLAVES_PEDIDO_OPCIONALES)) return false;
  if (!Array.isArray(v.cotizaciones) || v.cotizaciones.length > 10 || !v.cotizaciones.every(esCotizacion)) {
    return false;
  }
  if (v.cotizacion_adjudicada_indice !== null) {
    const idx = v.cotizacion_adjudicada_indice;
    if (
      typeof idx !== "number" ||
      !Number.isSafeInteger(idx) ||
      idx < 0 ||
      idx >= v.cotizaciones.length ||
      typeof v.estado !== "string" ||
      !ESTADOS_CON_ADJUDICACION.has(v.estado)
    ) {
      return false;
    }
    const elegida = v.cotizaciones[idx] as { estado: string; tipo_oferta: string };
    if (elegida.estado === "no_cotiza") return false;
    if (v.exige_marca === true && elegida.tipo_oferta === "alternativo") return false;
  }
  return (
    esTxt(v.importacion_clave, 80) &&
    (v.importacion_clave as string).length >= 3 &&
    typeof v.dni === "string" &&
    PATRON_DNI.test(v.dni) &&
    esAfiliadoMin(v.afiliado) &&
    esUnoDe(v.circuito, CIRCUITOS) &&
    esUnoDe(v.estado, ESTADOS_PEDIDO) &&
    anulacionCoherente(v) &&
    esTxtONulo(v.cobertura_auditoria ?? null, 40) &&
    esListaDeItems(v.items_adicionales) &&
    esTxtONulo(v.situacion_sss, 80) &&
    typeof v.fecha_recepcion === "string" &&
    PATRON_FECHA.test(v.fecha_recepcion) &&
    esFechaONula(v.fecha_pedido_droguerias) &&
    esFechaONula(v.fecha_presupuestos) &&
    esFechaONula(v.fecha_autorizacion) &&
    esFechaONula(v.fecha_dispensa) &&
    esTxtONulo(v.autorizado_por_texto, 120) &&
    typeof v.exige_marca === "boolean" &&
    esMontoPosONulo(v.precio_guia) &&
    esMontoPosONulo(v.precio_mis_validaciones) &&
    esMontoPosONulo(v.monto_adjudicado) &&
    esTxtONulo(v.motivo_eleccion, 500, false) &&
    esTxtONulo(v.lugar_entrega, 120) &&
    typeof v.informado_coberturas === "boolean" &&
    typeof v.factura_recibida === "boolean" &&
    esTxtONulo(v.observaciones, 2000, false) &&
    esItem(v.item)
  );
}

export function validarLotePedidos(lote: unknown): boolean {
  return Array.isArray(lote) && lote.length >= 1 && lote.length <= TOPE_LOTE_BASE && lote.every(esPedidoImportable);
}
