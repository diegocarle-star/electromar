"use server";

import { exigirUsuarioHabilitado } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  ERROR_DATOS_AVISO,
  avisarPushAviso,
  esIdAviso,
  refrescarAvisos,
  traducirErrorAviso,
} from "@/lib/avisos-directos/servidor";
import { ERRORES_AVISOS_DIRECTOS as E } from "@/lib/avisos-directos/textos";
import type {
  AvisoResumen,
  EstadoAviso,
  FiltrosAvisos,
  ResultadoAviso,
  ResultadoBusqueda,
  TemaAviso,
  TipoAviso,
} from "@/lib/avisos-directos/tipos";
import {
  validarAnulacion,
  validarAvisoNuevo,
  validarDecision,
  validarFiltros,
  validarRespuesta,
} from "@/lib/avisos-directos/validar";

// Acciones de Avisos directos. Quién puede hacer qué lo decide la base en cada
// RPC; acá se valida la forma y se traducen los códigos. Lo escrito puede
// llevar DATOS DE SALUD: nunca va a logs, push ni URL.

const PAGINA_MAXIMA = 1_000_000;
// La hora tal como la devuelve la base (con microsegundos).
const HORA_BASE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

const SIN_PERMISO: ResultadoAviso = { error: E.no_autorizado };

export async function crearAviso(datos: {
  destinatario: string;
  tema: string;
  titulo: string;
  detalle: string;
  tipo?: string;
  // Solo lo manda una pestaña abierta desde antes de las secciones.
  pideDecision?: boolean;
  archivos?: unknown;
}): Promise<ResultadoAviso> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return SIN_PERMISO;
  const aviso = validarAvisoNuevo(datos, usuario.id);
  if (!aviso.ok) return { error: aviso.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crear_aviso_directo", {
    p_destinatario: aviso.datos.destinatario,
    p_tema: aviso.datos.tema,
    p_titulo: aviso.datos.titulo,
    p_detalle: aviso.datos.detalle,
    p_pide_decision: aviso.datos.pideDecision,
    p_archivos: aviso.datos.archivos,
    p_tipo: aviso.datos.tipo,
  });
  if (error) return { error: traducirErrorAviso("crear_aviso_directo", error) };

  const id = Number(data);
  if (!esIdAviso(id)) {
    console.error("crear_aviso_directo falló:", "id_invalido");
    return ERROR_DATOS_AVISO;
  }
  avisarPushAviso(id);
  refrescarAvisos(id);
  return { ok: true, id };
}

// Las RPC que cambian un aviso ya creado. Si otro llegó primero
// (transicion_invalida), la pantalla trae el estado real.
async function cambiarAviso(id: number, funcion: string, parametros: object): Promise<ResultadoAviso> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(funcion, { p_id: id, ...parametros });
  if (!error) return { ok: true, id };
  if (error.message.includes("transicion_invalida")) refrescarAvisos(id);
  return { error: traducirErrorAviso(funcion, error) };
}

export async function confirmarVisto(id: number): Promise<ResultadoAviso> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return SIN_PERMISO;
  if (!esIdAviso(id)) return ERROR_DATOS_AVISO;

  const resultado = await cambiarAviso(id, "confirmar_visto_aviso_directo", {});
  if (resultado.ok) refrescarAvisos(id); // "Visto" no manda push
  return resultado;
}

export async function decidirAviso(id: number, decision: "aprobado" | "rechazado", motivo?: string): Promise<ResultadoAviso> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return SIN_PERMISO;
  if (!esIdAviso(id)) return ERROR_DATOS_AVISO;
  const valida = validarDecision({ decision, motivo });
  if (!valida.ok) return { error: valida.error };

  const resultado = await cambiarAviso(id, "decidir_aviso_directo", {
    p_decision: valida.datos.decision,
    p_motivo: valida.datos.motivo,
  });
  if (resultado.ok) {
    avisarPushAviso(id);
    refrescarAvisos(id);
  }
  return resultado;
}

export async function responderAviso(id: number, datos: { texto?: string; archivos?: unknown }): Promise<ResultadoAviso> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return SIN_PERMISO;
  if (!esIdAviso(id)) return ERROR_DATOS_AVISO;
  const respuesta = validarRespuesta(datos, usuario.id);
  if (!respuesta.ok) return { error: respuesta.error };

  const resultado = await cambiarAviso(id, "responder_aviso_directo", {
    p_texto: respuesta.datos.texto,
    p_archivos: respuesta.datos.archivos,
  });
  if (resultado.ok) {
    avisarPushAviso(id);
    refrescarAvisos(id);
  }
  return resultado;
}

export async function anularAviso(id: number, motivo: string): Promise<ResultadoAviso> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return SIN_PERMISO;
  if (!esIdAviso(id)) return ERROR_DATOS_AVISO;
  const valido = validarAnulacion(motivo);
  if (!valido.ok) return { error: valido.error };

  const resultado = await cambiarAviso(id, "anular_aviso_directo", { p_motivo: valido.datos });
  if (!resultado.ok) return resultado;
  // Push solo si ya lo habían visto (anulado, visto_en ya no cambia).
  const supabase = await createClient();
  const { data, error } = await supabase.from("avisos_directos").select("visto_en").eq("id", id).maybeSingle();
  if (error) console.error("anularAviso:", error.code ?? "sin código");
  if (data?.visto_en) avisarPushAviso(id);
  refrescarAvisos(id);
  return resultado;
}

// `hasta` es AvisoDetalle.novedadEn, sin tocar. Sin novedad no hay qué marcar.
export async function marcarLeido(id: number, hasta: string | null): Promise<ResultadoAviso> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return SIN_PERMISO;
  if (!esIdAviso(id)) return ERROR_DATOS_AVISO;
  if (hasta === null) return { ok: true, id };
  if (typeof hasta !== "string" || !HORA_BASE.test(hasta)) return ERROR_DATOS_AVISO;

  const resultado = await cambiarAviso(id, "marcar_leido_aviso_directo", { p_hasta: hasta });
  if (resultado.ok) refrescarAvisos(id);
  return resultado;
}

type FilaResumen = {
  id: number | string;
  soy_remitente: boolean;
  remitente_nombre: string;
  destinatario_nombre: string;
  tema: TemaAviso;
  titulo: string;
  pide_decision: boolean;
  estado: EstadoAviso;
  visto_en: string | null;
  creado_en: string;
  pendiente: boolean;
  tipo: TipoAviso;
  en_espera: boolean;
  respuestas: number;
  total: number | string;
};

const aResumen = (f: FilaResumen): AvisoResumen => ({
  id: Number(f.id),
  soyRemitente: f.soy_remitente,
  remitenteNombre: f.remitente_nombre,
  destinatarioNombre: f.destinatario_nombre,
  tema: f.tema,
  titulo: f.titulo,
  pideDecision: f.pide_decision,
  estado: f.estado,
  vistoEn: f.visto_en,
  creadoEn: f.creado_en,
  pendiente: f.pendiente,
  tipo: f.tipo,
  enEspera: f.en_espera,
  respuestas: f.respuestas,
});

// El texto buscado viaja en el cuerpo del pedido (RPC), nunca en la dirección.
// `pagina` arranca en 1, de a 20. Una página sin filas devuelve total 0.
export async function buscarAvisos(filtros: FiltrosAvisos, pagina = 1): Promise<ResultadoBusqueda> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return SIN_PERMISO;
  const validos = validarFiltros(filtros);
  if (!validos.ok) return { error: validos.error };
  if (!Number.isSafeInteger(pagina) || pagina < 1 || pagina > PAGINA_MAXIMA) return { error: E.filtro_invalido };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("listar_avisos_directos", {
    p_tema: validos.datos.tema,
    p_estado: validos.datos.estado,
    p_desde: validos.datos.desde,
    p_hasta: validos.datos.hasta,
    p_texto: validos.datos.texto,
    p_pagina: pagina,
    p_tipo: validos.datos.tipo,
  });
  if (error) return { error: traducirErrorAviso("listar_avisos_directos", error) };

  const filas = (data ?? []) as FilaResumen[];
  return { ok: true, avisos: filas.map(aResumen), total: Number(filas[0]?.total ?? 0) };
}
