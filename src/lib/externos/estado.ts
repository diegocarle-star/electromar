// Tipos y reglas puras de estado, lectura y chat de Consultas a externos.
import type { AdjuntoChat, MensajeChat } from "../chat/tipos";
import { ERRORES_EXTERNOS, ERROR_GENERICO_EXTERNOS, TEXTOS_EXTERNOS } from "./textos";

export type LadoConsulta = "externo" | "interno";
export type EstadoConsultaExterna = "abierta" | "finalizada";

export type ResumenConsultaExterna = {
  id: number;
  externo_id: number;
  externo_nombre?: string;
  asunto: string;
  abierta_por_nombre: string;
  abierta_desde: LadoConsulta;
  estado: EstadoConsultaExterna;
  nombre_expediente?: string | null;
  finalizada_por_nombre?: string | null;
  finalizada_en: string | null;
  ultimo_mensaje_en: string;
  ultimo_mensaje_de: LadoConsulta;
  creado_en: string;
  visto_en: string | null;
  puede_responder?: boolean;
};

export type MensajeConsultaExterna = {
  id: number;
  lado: LadoConsulta;
  autor_id: string | null;
  autor_nombre: string;
  texto: string;
  creado_en: string;
  adjunto?: AdjuntoChat;
};

export type EventoConsultaExterna = {
  id: number;
  tipo: "abierta" | "finalizada" | "reabierta";
  lado: LadoConsulta;
  actor_id?: string | null;
  actor_nombre: string;
  detalle?: string | null;
  creado_en: string;
};

export type DetalleConsultaExterna = {
  consulta: ResumenConsultaExterna & {
    resumen?: string | null;
    abierta_por?: string | null;
    finalizada_por?: string | null;
  };
  mensajes: MensajeConsultaExterna[];
  eventos: EventoConsultaExterna[];
};

const CODIGOS_EXTERNOS = Object.keys(ERRORES_EXTERNOS);

export function codigoErrorExterno(mensaje: string | undefined): string {
  if (!mensaje) return "desconocido";
  return CODIGOS_EXTERNOS.find((c) => mensaje.includes(c)) ?? "desconocido";
}

export function textoErrorExterno(mensaje: string | undefined): string {
  const codigo = codigoErrorExterno(mensaje);
  return ERRORES_EXTERNOS[codigo] ?? ERROR_GENERICO_EXTERNOS;
}

export function tieneMensajesNuevos(args: {
  ultimoMensajeEn: string;
  ultimoMensajeDe: LadoConsulta;
  vistoEn: string | null;
  miLado: LadoConsulta;
}): boolean {
  if (args.ultimoMensajeDe === args.miLado) return false;
  if (!args.vistoEn) return true;
  const tMsg = Date.parse(args.ultimoMensajeEn);
  const tVisto = Date.parse(args.vistoEn);
  if (Number.isNaN(tMsg)) return false;
  if (Number.isNaN(tVisto)) return true;
  return tMsg > tVisto;
}

export function contarConsultasConMensajesNuevos(
  consultas: ReadonlyArray<{ ultimo_mensaje_en: string; ultimo_mensaje_de: LadoConsulta; visto_en: string | null }>,
  miLado: LadoConsulta,
): number {
  let total = 0;
  for (const c of consultas) {
    if (
      tieneMensajesNuevos({
        ultimoMensajeEn: c.ultimo_mensaje_en,
        ultimoMensajeDe: c.ultimo_mensaje_de,
        vistoEn: c.visto_en,
        miLado,
      })
    ) {
      total++;
    }
  }
  return total;
}

// Convierte mensajes de la RPC al formato compartido de <PanelChat />.
// - Del lado externo: mis mensajes propios van a la derecha; compañeros de la misma org van a la izquierda con su nombre;
//   todos los internos van a la izquierda como "Pensando Salud" con clave "interno".
// - Del lado interno: los internos van a la derecha (mis propios sin repetir nombre; otros internos con su nombre real);
//   los externos van a la izquierda con el nombre del usuario externo.
export function mensajesExternoParaChat(
  mensajes: readonly MensajeConsultaExterna[],
  vista: LadoConsulta,
  yoId: string,
): MensajeChat[] {
  return mensajes.map((m) => {
    const mismoLado = m.lado === vista;
    const esMio = m.autor_id !== null && m.autor_id === yoId;
    const propio = vista === "interno" ? mismoLado : esMio;

    let autor: string | null;
    if (vista === "externo") {
      if (m.lado === "interno") autor = TEXTOS_EXTERNOS.entidadInterna;
      else autor = esMio ? null : m.autor_nombre;
    } else {
      if (m.lado === "externo") autor = m.autor_nombre;
      else autor = esMio ? null : m.autor_nombre;
    }

    const autorClave =
      vista === "externo" && m.lado === "interno" ? "interno" : (m.autor_id ?? `${m.lado}:${m.autor_nombre}`);

    return {
      id: m.id,
      texto: m.texto,
      creadoEn: m.creado_en,
      propio,
      autor,
      autorClave,
      ...(m.adjunto ? { adjunto: m.adjunto } : {}),
    };
  });
}
