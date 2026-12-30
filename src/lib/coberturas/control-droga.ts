// Control de la droga de un pedido contra el último formulario autorizado
// (Coberturas especiales). La REGLA vive solo en la base (private.cob_control_items):
// acá solo se arman los argumentos, se lee la respuesta y se cuenta. Funciones
// puras, probadas en pruebas/coberturas/control-droga.prueba.ts. Sin "server-only".
import {
  esEstadoCobertura,
  esUnidadConcentracion,
  esUnidadDosis,
  parsearDecimalDosis,
  type CoberturaItem,
  type PedidoEnCursoRef,
  type UnidadConcentracion,
  type UnidadDosis,
} from "./dosis";

export const ESTADOS_CONTROL = [
  "autorizada",
  "otra_presentacion",
  "a_revisar",
  "vencido",
  "no_esta",
  "sin_formulario",
  "formulario_anterior",
] as const;
export type EstadoControl = (typeof ESTADOS_CONTROL)[number];

export type MotivoControl = "droga_y_texto";

// Los que el área tiene que mirar: la otra presentación es solo un aviso; a_revisar sí cuenta.
export const ESTADOS_SIN_AUTORIZAR: readonly EstadoControl[] = [
  "a_revisar",
  "vencido",
  "no_esta",
  "sin_formulario",
  "formulario_anterior",
];

export const estaSinAutorizar = (estado: EstadoControl | null): boolean =>
  estado !== null && ESTADOS_SIN_AUTORIZAR.includes(estado);

export const esEstadoControl = (v: unknown): v is EstadoControl =>
  typeof v === "string" && (ESTADOS_CONTROL as readonly string[]).includes(v);

export type MedicamentoAutorizado = {
  nombreGenerico: string;
  presentacion: string;
  aDemanda?: boolean;
  dosisCantidad?: number | null;
  dosisUnidad?: UnidadDosis | null;
  envaseCantidad?: number | null;
  envaseUnidad?: UnidadDosis | null;
  concentracionValor?: number | null;
  concentracionUnidad?: UnidadConcentracion | null;
};

export type ControlItem = {
  // null: todavía no hay nada que controlar (ítem vacío) o no hay control guardado.
  estado: EstadoControl | null;
  // Motivo puntual de a_revisar (droga_y_texto: vademécum y descripción se contradicen).
  motivo: MotivoControl | null;
  // La droga figura en un formulario que espera al médico.
  enPendiente: boolean;
  // Con qué medicamento del formulario coincidió (autorizada, otra presentación, a_revisar, vencido).
  autorizado: MedicamentoAutorizado | null;
  // AAAA-MM-DD: cuándo vence (o venció) el último formulario autorizado.
  vence: string | null;
  // Cálculo de días de cobertura y cruce con entregas previas (null si no hay medicamento coincidente o no hay dato).
  cobertura?: CoberturaItem | null;
  // Pedido en curso de la misma droga, también cuando el ítem no está autorizado (null si no hay o no vino).
  enCurso?: PedidoEnCursoRef | null;
};

export const SIN_CONTROL: ControlItem = { estado: null, motivo: null, enPendiente: false, autorizado: null, vence: null, cobertura: null };

export const MAXIMO_ITEMS_CONTROL = 50;
export const LARGO_MAXIMO_DESCRIPCION_CONTROL = 200;

export type ItemParaControl = {
  drogaId: number | null;
  descripcion: string;
  cantidad?: number;
  envaseCantidad?: number | null;
  envaseUnidad?: UnidadDosis | null;
  concentracionValor?: number | null;
  concentracionUnidad?: UnidadConcentracion | null;
};
export type ConsultaControl = { afiliadoId: number; items: ItemParaControl[] };

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const tieneSoloClaves = (o: Record<string, unknown>, claves: readonly string[]) => Object.keys(o).every((k) => claves.includes(k));
const esId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const CLAVES_ITEM_CONTROL = [
  "drogaId",
  "descripcion",
  "cantidad",
  "envaseCantidad",
  "envaseUnidad",
  "concentracionValor",
  "concentracionUnidad",
] as const;

// Estricto: viene del navegador. Claves de más, ids raros o descripciones largas se rechazan.
export function validarConsultaControl(crudo: unknown): ConsultaControl | null {
  if (!esObjeto(crudo) || !tieneSoloClaves(crudo, ["afiliadoId", "items"]) || !esId(crudo.afiliadoId)) return null;
  if (!Array.isArray(crudo.items) || crudo.items.length > MAXIMO_ITEMS_CONTROL) return null;
  const items: ItemParaControl[] = [];
  for (const it of crudo.items) {
    if (!esObjeto(it) || !tieneSoloClaves(it, CLAVES_ITEM_CONTROL)) return null;
    const { drogaId, descripcion } = it;
    if (drogaId !== null && !esId(drogaId)) return null;
    if (typeof descripcion !== "string" || descripcion.length > LARGO_MAXIMO_DESCRIPCION_CONTROL || descripcion.includes("\u0000")) return null;

    const salida: ItemParaControl = { drogaId, descripcion };
    if (it.cantidad !== undefined) {
      if (typeof it.cantidad !== "number" || !Number.isFinite(it.cantidad) || it.cantidad <= 0 || it.cantidad > 10000) return null;
      salida.cantidad = Math.round(it.cantidad * 100) / 100;
    }
    if (it.envaseCantidad !== undefined || it.envaseUnidad !== undefined) {
      const ec = parsearDecimalDosis(it.envaseCantidad);
      if (ec === "invalido") return null;
      const eu = it.envaseUnidad === null || it.envaseUnidad === undefined || it.envaseUnidad === "" ? null : it.envaseUnidad;
      if (eu !== null && !esUnidadDosis(eu)) return null;
      if ((ec === null) !== (eu === null)) return null;
      if (ec !== null && eu !== null) {
        salida.envaseCantidad = ec;
        salida.envaseUnidad = eu;
      }
    }
    if (it.concentracionValor !== undefined || it.concentracionUnidad !== undefined) {
      const cv = parsearDecimalDosis(it.concentracionValor);
      if (cv === "invalido") return null;
      const cu = it.concentracionUnidad === null || it.concentracionUnidad === undefined || it.concentracionUnidad === "" ? null : it.concentracionUnidad;
      if (cu !== null && !esUnidadConcentracion(cu)) return null;
      if ((cv === null) !== (cu === null)) return null;
      if (cv !== null && cu !== null) {
        salida.concentracionValor = cv;
        salida.concentracionUnidad = cu;
      }
    }
    items.push(salida);
  }
  return { afiliadoId: crudo.afiliadoId, items };
}

// Los argumentos de la RPC cob_controlar_medicacion, con los nombres de la base.
export function argumentosRpcControl(consulta: ConsultaControl) {
  return {
    p_afiliado_id: consulta.afiliadoId,
    p_items: consulta.items.map((i) => ({
      droga_id: i.drogaId,
      descripcion: i.descripcion,
      ...(i.cantidad !== undefined ? { cantidad: i.cantidad } : {}),
      ...(i.envaseCantidad !== undefined && i.envaseCantidad !== null && i.envaseUnidad
        ? { envase_cantidad: i.envaseCantidad, envase_unidad: i.envaseUnidad }
        : {}),
      ...(i.concentracionValor !== undefined && i.concentracionValor !== null && i.concentracionUnidad
        ? { concentracion_valor: i.concentracionValor, concentracion_unidad: i.concentracionUnidad }
        : {}),
    })),
  };
}

const texto = (v: unknown): string | null => (typeof v === "string" ? v : null);
const numONull = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};

const motivoDe = (v: unknown): MotivoControl | null => (v === "droga_y_texto" ? "droga_y_texto" : null);

function parsearCobertura(crudo: unknown): CoberturaItem | null {
  if (!esObjeto(crudo) || !esEstadoCobertura(crudo.estado)) return null;
  const ant = esObjeto(crudo.anterior) ? crudo.anterior : null;
  const antId = ant ? numONull(ant.pedido_id) : null;
  const antHasta = ant ? texto(ant.hasta) : null;
  const enc = esObjeto(crudo.en_curso) ? crudo.en_curso : null;
  const encId = enc ? numONull(enc.pedido_id) : null;
  const encNum = enc ? numONull(enc.numero) : null;
  const encFecha = enc ? texto(enc.fecha_recepcion) : null;
  return {
    estado: crudo.estado,
    dias: numONull(crudo.dias),
    hasta: texto(crudo.hasta),
    excesoReceta: crudo.exceso_receta === true,
    anterior:
      ant && antId !== null && antHasta !== null
        ? {
            pedidoId: antId,
            numero: numONull(ant.numero),
            fechaDispensa: texto(ant.fecha_dispensa),
            dias: numONull(ant.dias),
            hasta: antHasta,
            diasRestantes: numONull(ant.dias_restantes),
          }
        : null,
    enCurso:
      encId !== null && encNum !== null && encFecha !== null
        ? { pedidoId: encId, numero: encNum, fechaRecepcion: encFecha }
        : null,
  };
}

function parsearEnCurso(crudo: unknown): PedidoEnCursoRef | null {
  if (!esObjeto(crudo)) return null;
  const pedidoId = numONull(crudo.pedido_id);
  const numero = numONull(crudo.numero);
  const fechaRecepcion = texto(crudo.fecha_recepcion);
  return pedidoId !== null && numero !== null && fechaRecepcion !== null ? { pedidoId, numero, fechaRecepcion } : null;
}

function parsearControlItem(crudo: unknown): ControlItem | null {
  if (!esObjeto(crudo)) return null;
  if (crudo.estado === null || crudo.estado === undefined) return SIN_CONTROL;
  if (!esEstadoControl(crudo.estado)) return null;
  const a = esObjeto(crudo.autorizado) ? crudo.autorizado : null;
  const nombre = a ? texto(a.nombre_generico) : null;
  const presentacion = a ? texto(a.presentacion) : null;
  const dosisUnid = a && esUnidadDosis(a.dosis_unidad) ? a.dosis_unidad : null;
  const envUnid = a && esUnidadDosis(a.envase_unidad) ? a.envase_unidad : null;
  const concUnid = a && esUnidadConcentracion(a.concentracion_unidad) ? a.concentracion_unidad : null;
  return {
    estado: crudo.estado,
    motivo: crudo.estado === "a_revisar" ? motivoDe(crudo.motivo) : null,
    enPendiente: crudo.en_pendiente === true,
    autorizado:
      nombre !== null && presentacion !== null
        ? {
            nombreGenerico: nombre,
            presentacion,
            ...(a?.a_demanda !== undefined ? { aDemanda: a.a_demanda === true } : {}),
            ...(a?.dosis_cantidad !== undefined ? { dosisCantidad: numONull(a.dosis_cantidad) } : {}),
            ...(dosisUnid ? { dosisUnidad: dosisUnid } : {}),
            ...(a?.envase_cantidad !== undefined ? { envaseCantidad: numONull(a.envase_cantidad) } : {}),
            ...(envUnid ? { envaseUnidad: envUnid } : {}),
            ...(a?.concentracion_valor !== undefined ? { concentracionValor: numONull(a.concentracion_valor) } : {}),
            ...(concUnid ? { concentracionUnidad: concUnid } : {}),
          }
        : null,
    vence: texto(crudo.vence),
    cobertura: parsearCobertura(crudo.cobertura),
    enCurso: parsearEnCurso(crudo.en_curso),
  };
}

// null si la base devolvió algo que no tiene la forma esperada (la pantalla no muestra estado).
export function parsearControl(crudo: unknown, cantidadEsperada: number): ControlItem[] | null {
  if (!Array.isArray(crudo) || crudo.length !== cantidadEsperada) return null;
  const salida: ControlItem[] = [];
  for (const c of crudo) {
    const item = parsearControlItem(c);
    if (!item) return null;
    salida.push(item);
  }
  return salida;
}

// ¿Hay algo para controlar? (un ítem vacío todavía no se manda).
export const hayQueControlar = (i: ItemParaControl): boolean => i.drogaId !== null || i.descripcion.trim() !== "";

export type ResumenControl = { sinAutorizar: number; controlados: number };

// "2 de 3": los que hay que mirar sobre los que se pudieron controlar.
export function resumirControl(controles: readonly ControlItem[]): ResumenControl {
  const controlados = controles.filter((c) => c.estado !== null);
  return { sinAutorizar: controlados.filter((c) => estaSinAutorizar(c.estado)).length, controlados: controlados.length };
}

// Lo guardado en el pedido, a partir de las columnas del ítem. Sin estado: no hay control (no se inventa).
export function controlGuardado(
  fila: {
    control_estado: unknown;
    control_en_pendiente: unknown;
    control_motivo?: unknown;
    cobertura_estado?: unknown;
    cobertura_dias?: unknown;
    cobertura_pedido_anterior_id?: unknown;
    cobertura_hasta_anterior?: unknown;
  },
  autorizado: MedicamentoAutorizado | null,
  vence: string | null,
): ControlItem {
  if (!esEstadoControl(fila.control_estado)) return SIN_CONTROL;
  const cobEstado = esEstadoCobertura(fila.cobertura_estado) ? fila.cobertura_estado : null;
  const antId = numONull(fila.cobertura_pedido_anterior_id);
  const antHasta = texto(fila.cobertura_hasta_anterior);
  const cobertura: CoberturaItem | null = cobEstado
    ? {
        estado: cobEstado,
        dias: numONull(fila.cobertura_dias),
        hasta: null,
        excesoReceta: cobEstado === "exceso_receta",
        anterior:
          antId !== null && antHasta !== null
            ? { pedidoId: antId, numero: null, fechaDispensa: null, dias: null, hasta: antHasta, diasRestantes: null }
            : null,
        enCurso: null,
      }
    : null;
  return {
    estado: fila.control_estado,
    motivo: fila.control_estado === "a_revisar" ? motivoDe(fila.control_motivo) : null,
    enPendiente: fila.control_en_pendiente === true,
    autorizado,
    vence,
    cobertura,
    enCurso: null,
  };
}

// "Hoy está autorizada": lo guardado no lo era y hoy la droga figura en un formulario vigente.
export const estaAutorizadaHoy = (guardado: ControlItem, hoy: ControlItem): boolean =>
  guardado.estado !== null && guardado.estado !== "autorizada" && hoy.estado === "autorizada";
