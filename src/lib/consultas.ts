import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioActual, type Usuario } from "@/lib/auth";
import { adjuntosDeChat } from "@/lib/chat/adjuntos-servidor";
import { esperaRespuesta, sinLeerAdmin, tieneRespuestaNueva } from "@/lib/consultas/formato";

// Cada consulta es una fila de "reportes" (la cabecera) más sus mensajes en
// "reporte_mensajes". Qué filas devuelve la base lo decide RLS; además, las
// páginas del empleado filtran por su propio id, porque a un admin RLS le
// devuelve las de todos.

export type EstadoConsulta = "abierto" | "en_curso" | "resuelto";

export type ResumenConsulta = {
  id: number;
  mensaje: string; // el primer mensaje
  estado: EstadoConsulta;
  herramienta: string | null;
  creadoEn: string;
  ultimoMensajeEn: string;
  ultimoMensajeDe: "empleado" | "admin";
  vistoPorAutorEn: string | null;
  vistoPorAdminEn: string | null;
  ultimoExtracto: string; // los primeros 120 caracteres del último mensaje (para la lista)
  respuestaNueva: boolean; // el dueño tiene una respuesta sin leer
  sinLeerAdmin: boolean; // lo último es del empleado y ningún admin lo abrió después
};

export type Mensaje = {
  id: number;
  autorId: string | null;
  autorUsuario: string | null;
  autorNombre: string | null;
  deAdmin: boolean;
  texto: string;
  creadoEn: string;
};

export type Consulta = ResumenConsulta & {
  perfilId: string | null;
  autorUsuario: string | null;
  autorNombre: string | null;
  autorAreas: string | null;
  actualizadoEn: string | null;
  actualizadoPor: string | null;
  mensajes: Mensaje[];
};

const COLUMNAS_RESUMEN =
  "id, mensaje, estado, creado_en, ultimo_mensaje_en, ultimo_mensaje_de, ultimo_extracto, visto_por_autor_en, visto_por_admin_en, herramientas(nombre)";

type FilaResumen = {
  id: number;
  mensaje: string;
  estado: string;
  creado_en: string;
  ultimo_mensaje_en: string;
  ultimo_mensaje_de: string;
  ultimo_extracto: string;
  visto_por_autor_en: string | null;
  visto_por_admin_en: string | null;
  herramientas: { nombre?: string } | { nombre?: string }[] | null;
};

function aResumen(r: FilaResumen): ResumenConsulta {
  const h = Array.isArray(r.herramientas) ? r.herramientas[0] : r.herramientas;
  const base = {
    id: r.id,
    mensaje: r.mensaje,
    estado: r.estado as EstadoConsulta,
    herramienta: h?.nombre ?? null,
    creadoEn: r.creado_en,
    ultimoMensajeEn: r.ultimo_mensaje_en,
    ultimoMensajeDe: r.ultimo_mensaje_de as ResumenConsulta["ultimoMensajeDe"],
    vistoPorAutorEn: r.visto_por_autor_en,
    vistoPorAdminEn: r.visto_por_admin_en,
    ultimoExtracto: r.ultimo_extracto,
  };
  return { ...base, respuestaNueva: tieneRespuestaNueva(base), sinLeerAdmin: sinLeerAdmin(base) };
}

// Para las páginas de consultas del empleado: con contraseña provisoria,
// primero hay que cambiarla (mismo criterio que el inicio).
export async function usuarioParaConsultas(): Promise<Usuario> {
  const usuario = await getUsuarioActual();
  if (usuario.activo && usuario.debeCambiarClave) redirect("/cuenta?primera=1");
  return usuario;
}

// Las consultas propias, la de último movimiento arriba.
export async function getMisConsultas(usuarioId: string): Promise<ResumenConsulta[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reportes")
    .select(COLUMNAS_RESUMEN)
    .eq("perfil_id", usuarioId)
    .order("ultimo_mensaje_en", { ascending: false })
    .limit(200);
  if (error) {
    console.error("getMisConsultas:", error.code);
    return [];
  }
  return (data as FilaResumen[]).map(aResumen);
}

// Una consulta con todos sus mensajes. Con `soloDe`, solo si es de esa
// persona (vista del empleado). Si no existe o no la puede ver: null.
export async function getConsulta(id: number, soloDe?: string): Promise<Consulta | null> {
  const supabase = await createClient();
  let pedido = supabase
    .from("reportes")
    .select(
      `${COLUMNAS_RESUMEN}, perfil_id, autor_usuario, autor_nombre, autor_areas, actualizado_en, actualizado_por`,
    )
    .eq("id", id);
  if (soloDe) pedido = pedido.eq("perfil_id", soloDe);

  const [{ data: fila, error }, { data: mensajes, error: errorMensajes }, adjuntos] = await Promise.all([
    pedido.maybeSingle(),
    supabase
      .from("reporte_mensajes")
      .select("id, autor_id, autor_usuario, autor_nombre, de_admin, texto, creado_en")
      .eq("reporte_id", id)
      .order("creado_en", { ascending: true })
      .order("id", { ascending: true }),
    adjuntosDeChat("consulta", id),
  ]);
  if (error || errorMensajes) {
    console.error("getConsulta:", id, error?.code ?? errorMensajes?.code);
    return null;
  }
  if (!fila) return null;

  const f = fila as FilaResumen & {
    perfil_id: string | null;
    autor_usuario: string | null;
    autor_nombre: string | null;
    autor_areas: string | null;
    actualizado_en: string | null;
    actualizado_por: string | null;
  };
  return {
    ...aResumen(f),
    perfilId: f.perfil_id,
    autorUsuario: f.autor_usuario,
    autorNombre: f.autor_nombre,
    autorAreas: f.autor_areas,
    actualizadoEn: f.actualizado_en,
    actualizadoPor: f.actualizado_por,
    mensajes: (mensajes ?? []).map((m) => ({
      id: m.id,
      autorId: m.autor_id,
      autorUsuario: m.autor_usuario,
      autorNombre: m.autor_nombre,
      deAdmin: m.de_admin,
      texto: m.texto,
      creadoEn: m.creado_en,
      adjunto: adjuntos.get(Number(m.id)),
    })),
  };
}

// ---------------------------------------------------------------------
// Para los admins
// ---------------------------------------------------------------------

export const FILTROS_ADMIN = ["esperan", "en_curso", "resueltas", "todas"] as const;
export type FiltroAdmin = (typeof FILTROS_ADMIN)[number];

export type ConsultaAdmin = ResumenConsulta & {
  autorUsuario: string | null;
  autorNombre: string | null;
  autorAreas: string | null;
  esperaRespuesta: boolean;
};

// Todas las consultas (RLS solo se las da completas a un admin), filtradas.
// "Esperan respuesta": lo último lo escribió el empleado y no está resuelta.
export async function getConsultasAdmin(filtro: FiltroAdmin): Promise<ConsultaAdmin[]> {
  const supabase = await createClient();
  let pedido = supabase
    .from("reportes")
    .select(`${COLUMNAS_RESUMEN}, autor_usuario, autor_nombre, autor_areas`)
    .order("ultimo_mensaje_en", { ascending: false })
    .limit(200);

  if (filtro === "esperan") pedido = pedido.eq("ultimo_mensaje_de", "empleado").neq("estado", "resuelto");
  if (filtro === "en_curso") pedido = pedido.eq("estado", "en_curso");
  if (filtro === "resueltas") pedido = pedido.eq("estado", "resuelto");

  const { data, error } = await pedido;
  if (error) {
    console.error("getConsultasAdmin:", error.code);
    return [];
  }

  type Fila = FilaResumen & {
    autor_usuario: string | null;
    autor_nombre: string | null;
    autor_areas: string | null;
  };
  return (data as Fila[]).map((r) => {
    const resumen = aResumen(r);
    return {
      ...resumen,
      autorUsuario: r.autor_usuario,
      autorNombre: r.autor_nombre,
      autorAreas: r.autor_areas,
      esperaRespuesta: esperaRespuesta(resumen),
    };
  });
}

// Cuántas consultas esperan respuesta (número de "Consultas" en el menú lateral).
export async function contarEsperanRespuesta(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("reportes")
    .select("id", { count: "exact", head: true })
    .eq("ultimo_mensaje_de", "empleado")
    .neq("estado", "resuelto");
  if (error) {
    console.error("contarEsperanRespuesta:", error.code);
    return 0;
  }
  return count ?? 0;
}

// ---------------------------------------------------------------------

// Cuántas consultas propias tienen una respuesta sin leer (para el menú lateral).
// Se trae solo lo justo y se compara acá: la API no compara dos columnas.
export async function contarRespuestasNuevas(usuarioId: string): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reportes")
    .select("ultimo_mensaje_en, visto_por_autor_en")
    .eq("perfil_id", usuarioId)
    .eq("ultimo_mensaje_de", "admin");
  if (error) {
    console.error("contarRespuestasNuevas:", error.code);
    return 0;
  }
  return (data ?? []).filter((r) =>
    tieneRespuestaNueva({
      ultimoMensajeDe: "admin",
      ultimoMensajeEn: r.ultimo_mensaje_en,
      vistoPorAutorEn: r.visto_por_autor_en,
    }),
  ).length;
}
