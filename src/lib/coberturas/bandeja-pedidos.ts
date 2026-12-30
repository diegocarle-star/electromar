// Bandeja de pedidos paginada (Coberturas especiales): validación de lo que
// pide el navegador y lectura de lo que devuelve la base (RPC
// cob_bandeja_pedidos). Funciones puras (sin base ni red), probadas en
// pruebas/coberturas/bandeja-pedidos.prueba.ts. Sin "server-only": las usan la
// Server Action y la pantalla.
//
// Privacidad: el texto buscado y los filtros viajan solo en el cuerpo de una
// Server Action, nunca en la URL ni en logs. Un confidencial llega con su
// código y sin DNI: la base lo resuelve y tampoco lo deja buscar por su nombre.

import { ESTADOS_PEDIDO, ESTADOS_SUR_PEDIDO, type EstadoPedido } from "./estados";
import { normalizarEnteEntidad } from "./ente-entidad";
import { nombreVisible } from "./formato";
import type { ResumenKpis } from "./kpis";
import {
  armarResumenItemsCorto,
  FILTROS_PEDIDOS_VACIOS,
  type ConteoPedidos,
  type FilaPedidoLista,
  type FiltrosPedidos,
} from "./pedidos-vista";
import type { ResumenSur } from "./sur";
import { CIRCUITOS, TEXTOS, type Circuito } from "./textos";

export const TAMANO_PAGINA_BANDEJA = 50;
export const LARGO_MAXIMO_BUSQUEDA = 100;
export const TAMANO_LOTE_EXCEL = 500;
export const MAXIMO_FILAS_EXCEL = 20000;
const MAXIMA_PAGINA = 20000;

// La bandeja abre en "En curso": lo que todavía no terminó.
export const FILTROS_INICIALES_BANDEJA: FiltrosPedidos = { ...FILTROS_PEDIDOS_VACIOS, estado: "en_curso" };

export type ConsultaBandeja = { filtros: FiltrosPedidos; pagina: number };

export type ResumenBandeja = { conteo: ConteoPedidos; kpis: ResumenKpis; sur: ResumenSur };

export type RespuestaBandeja = {
  total: number;
  filas: FilaPedidoLista[];
  resumen: ResumenBandeja | null;
};

const ESTADOS_FILTRO: readonly string[] = ["", "en_curso", ...ESTADOS_PEDIDO];
const CIRCUITOS_FILTRO: readonly string[] = ["", ...CIRCUITOS];
const SUR_FILTRO: readonly string[] = ["", ...ESTADOS_SUR_PEDIDO];

const CLAVES_FILTROS = ["texto", "estado", "circuito", "surEstado", "sinAutorizar"] as const;
const CLAVES_CONSULTA = ["filtros", "pagina"] as const;

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const tieneSoloClaves = (o: Record<string, unknown>, claves: readonly string[]) =>
  Object.keys(o).every((k) => claves.includes(k));

// Estricto: un filtro con claves de más o valores raros se rechaza (viene del navegador).
export function validarFiltrosBandeja(crudo: unknown): FiltrosPedidos | null {
  if (!esObjeto(crudo) || !tieneSoloClaves(crudo, CLAVES_FILTROS)) return null;
  const { texto, estado, circuito, surEstado, sinAutorizar } = crudo;
  if (typeof texto !== "string" || texto.includes("\u0000") || texto.trim().length > LARGO_MAXIMO_BUSQUEDA) return null;
  if (typeof estado !== "string" || !ESTADOS_FILTRO.includes(estado)) return null;
  if (typeof circuito !== "string" || !CIRCUITOS_FILTRO.includes(circuito)) return null;
  if (typeof surEstado !== "string" || !SUR_FILTRO.includes(surEstado)) return null;
  if (sinAutorizar !== undefined && typeof sinAutorizar !== "boolean") return null;
  return {
    texto: texto.trim(),
    estado: estado as FiltrosPedidos["estado"],
    circuito: circuito as FiltrosPedidos["circuito"],
    surEstado: surEstado as FiltrosPedidos["surEstado"],
    ...(sinAutorizar === true ? { sinAutorizar: true } : {}),
  };
}

export function validarConsultaBandeja(crudo: unknown): ConsultaBandeja | null {
  if (!esObjeto(crudo) || !tieneSoloClaves(crudo, CLAVES_CONSULTA)) return null;
  const filtros = validarFiltrosBandeja(crudo.filtros);
  const { pagina } = crudo;
  if (!filtros || typeof pagina !== "number" || !Number.isSafeInteger(pagina)) return null;
  if (pagina < 1 || pagina > MAXIMA_PAGINA) return null;
  return { filtros, pagina };
}

// Deja el primero de cada pedido (el Excel se pide en lotes y uno puede repetirse).
export function sinPedidosRepetidos<T extends { id: number }>(filas: readonly T[]): T[] {
  const vistos = new Set<number>();
  return filas.filter((f) => !vistos.has(f.id) && vistos.add(f.id));
}

export const desdeDePagina = (pagina: number): number => (pagina - 1) * TAMANO_PAGINA_BANDEJA;

export const totalPaginas = (total: number): number => Math.max(1, Math.ceil(total / TAMANO_PAGINA_BANDEJA));

// Argumentos de la RPC en el orden y con los nombres que espera la base.
export function argumentosRpcBandeja(filtros: FiltrosPedidos, limite: number, desde: number, conResumen: boolean) {
  // El filtro de medicación sin autorizar viaja solo si está activo (la RPC de 7 parámetros sigue andando).
  return {
    ...(filtros.sinAutorizar === true ? { p_sin_autorizar: true } : {}),
    p_texto: filtros.texto,
    p_estado: filtros.estado,
    p_circuito: filtros.circuito,
    p_sur: filtros.surEstado,
    p_limite: limite,
    p_desde: desde,
    p_con_resumen: conResumen,
  };
}

function numero(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const texto = (v: unknown): string | null => (typeof v === "string" ? v : null);

const esEstado = (v: unknown): v is EstadoPedido => typeof v === "string" && (ESTADOS_PEDIDO as readonly string[]).includes(v);
const esCircuito = (v: unknown): v is Circuito => typeof v === "string" && (CIRCUITOS as readonly string[]).includes(v);
const esSur = (v: unknown): v is FilaPedidoLista["surEstado"] =>
  typeof v === "string" && (ESTADOS_SUR_PEDIDO as readonly string[]).includes(v);

function parsearFila(crudo: unknown): FilaPedidoLista | null {
  if (!esObjeto(crudo)) return null;
  const id = numero(crudo.id);
  const numeroPedido = numero(crudo.numero);
  const afiliadoId = numero(crudo.afiliado_id);
  const fechaRecepcion = texto(crudo.fecha_recepcion);
  const { estado, circuito, sur_estado: surEstado } = crudo;
  if (id === null || numeroPedido === null || afiliadoId === null || fechaRecepcion === null) return null;
  if (!esEstado(estado) || !esCircuito(circuito) || !esSur(surEstado)) return null;

  const esConfidencial = crudo.es_confidencial === true;
  const nombre = texto(crudo.afiliado_nombre);
  const primero = esObjeto(crudo.primer_item) ? crudo.primer_item : null;
  const cantidadPrimero = primero ? numero(primero.cantidad) : null;
  const descripcionPrimero = primero ? texto(primero.descripcion) : null;

  return {
    id,
    numero: numeroPedido,
    afiliadoId,
    afiliadoNombre: nombreVisible({
      apellidoNombre: nombre ?? TEXTOS.dniOculto,
      esConfidencial,
      codigoConfidencial: nombre,
    }),
    // Defensa en profundidad: la base ya manda null, pero un confidencial nunca lleva DNI.
    afiliadoDni: esConfidencial ? null : texto(crudo.afiliado_dni),
    esConfidencial,
    ...normalizarEnteEntidad(crudo.ente, crudo.entidad),
    circuito,
    estado,
    fechaRecepcion,
    fechaAutorizacion: texto(crudo.fecha_autorizacion),
    fechaDispensa: texto(crudo.fecha_dispensa),
    precioGuia: numero(crudo.precio_guia),
    drogueriaAdjudicada: texto(crudo.drogueria_adjudicada),
    montoAdjudicado: numero(crudo.monto_adjudicado),
    cantidadCotizaciones: numero(crudo.cantidad_cotizaciones) ?? 0,
    surEstado,
    totalSur: numero(crudo.total_sur) ?? 0,
    resumenItems: armarResumenItemsCorto(
      descripcionPrimero !== null && cantidadPrimero !== null
        ? { descripcion: descripcionPrimero, cantidad: cantidadPrimero, cantidadTexto: texto(primero?.cantidad_texto) }
        : null,
      numero(crudo.cantidad_items) ?? 0,
    ),
    itemsControlados: numero(crudo.items_controlados) ?? 0,
    itemsSinAutorizar: numero(crudo.items_sin_autorizar) ?? 0,
    lugarEntrega: texto(crudo.lugar_entrega),
    observaciones: texto(crudo.observaciones),
    importado: crudo.importado === true,
  };
}

function parsearConteo(crudo: unknown): ConteoPedidos | null {
  if (!esObjeto(crudo)) return null;
  const todos = numero(crudo.todos);
  const enCurso = numero(crudo.en_curso);
  if (todos === null || enCurso === null) return null;
  const conteo = { todos, en_curso: enCurso } as ConteoPedidos;
  for (const estado of ESTADOS_PEDIDO) {
    const n = numero(crudo[estado]);
    if (n === null) return null;
    conteo[estado] = n;
  }
  return conteo;
}

function parsearKpis(crudo: unknown): ResumenKpis | null {
  if (!esObjeto(crudo)) return null;
  const activos = numero(crudo.activos);
  const dispensados = numero(crudo.dispensados);
  const ahorro = numero(crudo.ahorroTotalVsGuia);
  if (activos === null || dispensados === null || ahorro === null) return null;
  return {
    activos,
    dispensados,
    promedioDiasCompra: numero(crudo.promedioDiasCompra),
    promedioDiasDispensa: numero(crudo.promedioDiasDispensa),
    ahorroTotalVsGuia: ahorro,
  };
}

function parsearBloqueSur(crudo: unknown): { cantidad: number; monto: number } | null {
  if (!esObjeto(crudo)) return null;
  const cantidad = numero(crudo.cantidad);
  const monto = numero(crudo.monto);
  return cantidad === null || monto === null ? null : { cantidad, monto };
}

function parsearSur(crudo: unknown): ResumenSur | null {
  if (!esObjeto(crudo)) return null;
  const pendiente = parsearBloqueSur(crudo.pendiente);
  const presentado = parsearBloqueSur(crudo.presentado);
  const cobrado = parsearBloqueSur(crudo.cobrado);
  const totalRecuperable = numero(crudo.totalRecuperable);
  if (!pendiente || !presentado || !cobrado || totalRecuperable === null) return null;
  return { pendiente, presentado, cobrado, totalRecuperable };
}

// null si la respuesta de la base no tiene la forma esperada (la pantalla muestra error).
export function parsearRespuestaBandeja(crudo: unknown): RespuestaBandeja | null {
  if (!esObjeto(crudo) || !Array.isArray(crudo.filas)) return null;
  const total = numero(crudo.total);
  if (total === null) return null;
  const filas: FilaPedidoLista[] = [];
  for (const f of crudo.filas) {
    const fila = parsearFila(f);
    if (!fila) return null;
    filas.push(fila);
  }
  if (crudo.conteo === null || crudo.conteo === undefined) return { total, filas, resumen: null };
  const conteo = parsearConteo(crudo.conteo);
  const kpis = parsearKpis(crudo.kpis);
  const sur = parsearSur(crudo.sur);
  if (!conteo || !kpis || !sur) return null;
  return { total, filas, resumen: { conteo, kpis, sur } };
}
