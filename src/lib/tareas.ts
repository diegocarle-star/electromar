import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Usuario } from "@/lib/auth";
import { adjuntosDeChat } from "@/lib/chat/adjuntos-servidor";
import type { Empresa, EstadoTarea, FiltroEmpresa, FiltroEstado } from "@/lib/tareas/textos";
import { contarMensajesNuevos, type ConteoMensajesNuevos, type MensajeDeTarea } from "@/lib/tareas/mensajes";
import {
  clasificarVencimientos,
  completadaTardeVisible,
  DIA,
  estaBloqueadaPorPlazo,
  estaHabilitada,
  estaPorVencer,
  estaVencida,
  type Vencimientos,
} from "@/lib/tareas/tiempo";

// Lecturas de Tareas, siempre con la sesión de quien mira. Qué filas
// devuelve la base lo decide RLS: un empleado activo ve solo sus tareas (y
// su historial); un admin, todas. Nunca se loguean títulos, motivos ni
// nombres: solo códigos de error.

export type Tarea = {
  id: number;
  titulo: string;
  descripcion: string | null;
  asignadoId: string;
  estado: EstadoTarea;
  venceEn: string;
  motivoBloqueo: string | null;
  completadaEn: string | null;
  motivoAnulacion: string | null;
  habilitadaHasta: string | null; // nueva fecha límite si la habilitaron después de vencer
  empresa: Empresa | null; // null = Sin asignar
  creadoPorNombre: string | null;
  creadoEn: string;
  actualizadoEn: string;
  // Chat: lo que hace falta para el punto de "mensaje nuevo" y para el "Visto".
  ultimoMensajeEn: string | null;
  ultimoMensajeDe: "asignado" | "admin" | null;
  vistoPorAsignadoEn: string | null;
  vistoPorAdminEn: string | null;
  vistoPorAsignadorEn: string | null; // cuándo la abrió quien la asignó (si no es admin)
};

export type TareaConPersona = Tarea & { asignadoNombre: string };

export type EventoTarea = {
  id: number;
  tipo: string;
  motivo: string | null;
  venceAntes: string | null;
  venceDespues: string | null;
  empresaAntes: Empresa | null; // solo en "empresa_cambiada"
  empresaDespues: Empresa | null;
  autorNombre: string | null;
  creadoEn: string;
};

export type Persona = { id: string; usuario: string; nombre: string; activo: boolean };

const COLUMNAS =
  "id, titulo, descripcion, asignado_id, estado, vence_en, motivo_bloqueo, completada_en, motivo_anulacion, habilitada_hasta, empresa, creado_por_nombre, creado_en, actualizado_en, ultimo_mensaje_en, ultimo_mensaje_de, visto_por_asignado_en, visto_por_admin_en, visto_por_asignador_en";

type Fila = {
  id: number;
  titulo: string;
  descripcion: string | null;
  asignado_id: string;
  estado: string;
  vence_en: string;
  motivo_bloqueo: string | null;
  completada_en: string | null;
  motivo_anulacion: string | null;
  habilitada_hasta: string | null;
  empresa: string | null;
  creado_por_nombre: string | null;
  creado_en: string;
  actualizado_en: string;
  ultimo_mensaje_en: string | null;
  ultimo_mensaje_de: string | null;
  visto_por_asignado_en: string | null;
  visto_por_admin_en: string | null;
  visto_por_asignador_en: string | null;
};

const aTarea = (f: Fila): Tarea => ({
  id: Number(f.id),
  titulo: f.titulo,
  descripcion: f.descripcion,
  asignadoId: f.asignado_id,
  estado: f.estado as EstadoTarea,
  venceEn: f.vence_en,
  motivoBloqueo: f.motivo_bloqueo,
  completadaEn: f.completada_en,
  motivoAnulacion: f.motivo_anulacion,
  habilitadaHasta: f.habilitada_hasta,
  empresa: f.empresa as Empresa | null,
  creadoPorNombre: f.creado_por_nombre,
  creadoEn: f.creado_en,
  actualizadoEn: f.actualizado_en,
  ultimoMensajeEn: f.ultimo_mensaje_en,
  ultimoMensajeDe: f.ultimo_mensaje_de as Tarea["ultimoMensajeDe"],
  vistoPorAsignadoEn: f.visto_por_asignado_en,
  vistoPorAdminEn: f.visto_por_admin_en,
  vistoPorAsignadorEn: f.visto_por_asignador_en,
});

const MAXIMO = 500; // ~5 personas: alcanza de sobra
const MAXIMO_MENSAJES = 1000; // una tarea con más de esto es raro; se ven los primeros

// Mis tareas (también para un admin: acá solo las suyas).
export async function getMisTareas(usuarioId: string): Promise<Tarea[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tareas")
    .select(COLUMNAS)
    .eq("asignado_id", usuarioId)
    .order("vence_en")
    .limit(MAXIMO);
  if (error) {
    console.error("getMisTareas:", error.code);
    throw new Error("tareas");
  }
  return ((data ?? []) as Fila[]).map(aTarea);
}

async function getEventos(tareaId: number): Promise<EventoTarea[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tarea_eventos")
    .select("id, tipo, motivo, vence_antes, vence_despues, empresa_antes, empresa_despues, autor_nombre, creado_en")
    .eq("tarea_id", tareaId)
    .order("creado_en")
    .order("id");
  if (error) {
    console.error("getEventos:", tareaId, error.code);
    return [];
  }
  return (data ?? []).map((e) => ({
    id: Number(e.id),
    tipo: e.tipo as string,
    motivo: e.motivo as string | null,
    venceAntes: e.vence_antes as string | null,
    venceDespues: e.vence_despues as string | null,
    empresaAntes: e.empresa_antes as Empresa | null,
    empresaDespues: e.empresa_despues as Empresa | null,
    autorNombre: e.autor_nombre as string | null,
    creadoEn: e.creado_en as string,
  }));
}

// Los mensajes del chat de una tarea, con la sesión de quien mira (RLS: el
// asignado activo o un admin; a cualquier otro le llegan cero filas).
export async function getMensajesTarea(tareaId: number): Promise<MensajeDeTarea[]> {
  const supabase = await createClient();
  const [{ data, error }, adjuntos] = await Promise.all([
    supabase
      .from("tarea_mensajes")
      .select("id, autor_id, autor_nombre, de_admin, texto, creado_en")
      .eq("tarea_id", tareaId)
      .order("creado_en")
      .order("id")
      .limit(MAXIMO_MENSAJES),
    adjuntosDeChat("tarea", tareaId),
  ]);
  if (error) {
    console.error("getMensajesTarea:", tareaId, error.code);
    return [];
  }
  return (data ?? []).map((m) => ({
    adjunto: adjuntos.get(Number(m.id)),
    id: Number(m.id),
    autorId: m.autor_id as string | null,
    autorNombre: m.autor_nombre as string | null,
    deAdmin: Boolean(m.de_admin),
    texto: m.texto as string,
    creadoEn: m.creado_en as string,
  }));
}

export type DetalleTarea = { tarea: TareaConPersona; eventos: EventoTarea[] };

// Una tarea con su historial. Con `soloDe`, solo si es de esa persona (la
// pantalla del empleado): si no, null y la página da 404, sin distinguir
// una ajena de una que no existe. Con `creadaPor`, solo si la creó esa persona
// para otra (la pantalla de quien asigna sin ser admin): el nombre sale de
// personas_asignables, porque esa persona no puede leer perfiles ajenos.
export async function getTarea(
  id: number,
  opciones: { soloDe?: string; creadaPor?: string } = {},
): Promise<DetalleTarea | null> {
  const supabase = await createClient();
  let pedido = supabase.from("tareas").select(COLUMNAS).eq("id", id);
  if (opciones.soloDe) pedido = pedido.eq("asignado_id", opciones.soloDe);
  if (opciones.creadaPor) pedido = pedido.eq("creado_por", opciones.creadaPor).neq("asignado_id", opciones.creadaPor);
  const { data, error } = await pedido.maybeSingle();
  if (error) {
    console.error("getTarea:", id, error.code);
    return null;
  }
  if (!data) return null;
  const tarea = aTarea(data as Fila);
  const nombrePedido = opciones.creadaPor ? nombreEntreAsignables(tarea.asignadoId) : nombreDe(tarea.asignadoId);
  const [eventos, nombre] = await Promise.all([getEventos(id), nombrePedido]);
  return { tarea: { ...tarea, asignadoNombre: nombre }, eventos };
}

// El nombre de una persona. Un empleado solo puede leer su propio perfil, que
// es justo el de sus tareas; un admin, cualquiera.
async function nombreDe(perfilId: string): Promise<string> {
  const supabase = await createClient();
  const { data } = await supabase.from("perfiles").select("usuario, nombre").eq("id", perfilId).maybeSingle();
  return (data?.nombre as string | null) || (data?.usuario as string | null) || "—";
}

async function nombreEntreAsignables(perfilId: string): Promise<string> {
  const persona = (await getPersonasAsignables()).find((p) => p.id === perfilId);
  return persona?.nombre || "—";
}

// ---------------------------------------------------------------------
// Para los admins (RLS solo les da todo a ellos; igual las páginas llaman
// a exigirAdmin antes).
// ---------------------------------------------------------------------

// Todas las personas (también las inactivas, para poner nombre a sus tareas viejas).
export async function getPersonas(): Promise<Persona[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("perfiles").select("id, usuario, nombre, activo").order("nombre");
  if (error) {
    console.error("getPersonas:", error.code);
    return [];
  }
  return (data ?? []).map((p) => ({
    id: p.id as string,
    usuario: p.usuario as string,
    nombre: (p.nombre as string | null) || (p.usuario as string),
    activo: Boolean(p.activo),
  }));
}

const conNombre = (tareas: Tarea[], personas: Persona[]): TareaConPersona[] => {
  const nombres = new Map(personas.map((p) => [p.id, p.nombre]));
  return tareas.map((t) => ({ ...t, asignadoNombre: nombres.get(t.asignadoId) ?? "—" }));
};

export type FiltrosAdmin = { persona?: string; estado?: FiltroEstado; empresa?: FiltroEmpresa };

// Lista del admin con filtros. "vencida" no es columna: se piden las
// abiertas y se filtran acá con la hora de ahora.
export async function getTareasAdmin(filtros: FiltrosAdmin, ahora: Date): Promise<{ tareas: TareaConPersona[]; personas: Persona[] }> {
  const supabase = await createClient();
  let pedido = supabase.from("tareas").select(COLUMNAS).order("vence_en", { ascending: false }).limit(MAXIMO);
  if (filtros.persona) pedido = pedido.eq("asignado_id", filtros.persona);
  if (filtros.empresa === "sin") pedido = pedido.is("empresa", null);
  else if (filtros.empresa) pedido = pedido.eq("empresa", filtros.empresa);
  if (filtros.estado === "vencida") pedido = pedido.in("estado", ["pendiente", "bloqueada"]).lt("vence_en", ahora.toISOString());
  else if (filtros.estado) pedido = pedido.eq("estado", filtros.estado);

  const [{ data, error }, personas] = await Promise.all([pedido, getPersonas()]);
  if (error) {
    console.error("getTareasAdmin:", error.code);
    throw new Error("tareas");
  }
  let tareas = ((data ?? []) as Fila[]).map(aTarea);
  if (filtros.estado === "vencida") tareas = tareas.filter((t) => estaVencida(t, ahora));
  return { tareas: conNombre(tareas, personas), personas };
}

// Cuántas veces se habilitó cada tarea (id → cantidad), para el registro. Solo
// lo lee un admin (RLS); si falla, el registro sale sin esa columna en cero.
export async function getHabilitaciones(): Promise<Map<number, number>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("tarea_eventos").select("tarea_id").eq("tipo", "habilitada").limit(5000);
  if (error) {
    console.error("getHabilitaciones:", error.code);
    return new Map();
  }
  const cuenta = new Map<number, number>();
  for (const e of data ?? []) {
    const id = Number(e.tarea_id);
    cuenta.set(id, (cuenta.get(id) ?? 0) + 1);
  }
  return cuenta;
}

// ---------------------------------------------------------------------
// Asignar tareas (permiso perfiles.asigna_tareas, para quien no es admin)
// ---------------------------------------------------------------------

// ¿Quien mira puede asignar tareas? Consulta aparte (como puedeHabilitarVencidas):
// si la base todavía no tiene la migración, falla sola sin romper el login. Un
// admin usa su panel, no esta pantalla: para él es false. La base lo vuelve a
// controlar en cada acción.
export const puedeAsignarTareas = cache(async (usuario: Usuario): Promise<boolean> => {
  if (usuario.esAdmin || !usuario.activo || usuario.debeCambiarClave) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.from("perfiles").select("asigna_tareas").eq("id", usuario.id).maybeSingle();
  if (error) return false;
  return Boolean(data?.asigna_tareas);
});

export type PersonaAsignable = Persona & { asignable: boolean };

// Las personas para "Nueva tarea" de quien asigna: las de su lista más las de
// tareas que ya creó (asignable = false si ya no están en la lista). Sin
// permiso, la base devuelve cero filas. Si falla, la pantalla no ofrece a nadie.
export const getPersonasAsignables = cache(async (): Promise<PersonaAsignable[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("personas_asignables");
  if (error) {
    console.error("getPersonasAsignables:", error.code);
    return [];
  }
  return ((data ?? []) as Record<string, unknown>[]).map((p) => ({
    id: p.id as string,
    usuario: p.usuario as string,
    nombre: (p.nombre as string | null) || (p.usuario as string),
    activo: Boolean(p.activo),
    asignable: Boolean(p.asignable),
  }));
});

// Las tareas que creó esta persona para otras, con el nombre de a quién. Las
// abiertas primero, y dentro de cada grupo la fecha límite más cercana.
export async function getTareasAsignadas(usuarioId: string): Promise<TareaConPersona[]> {
  const supabase = await createClient();
  const [{ data, error }, personas] = await Promise.all([
    supabase
      .from("tareas")
      .select(COLUMNAS)
      .eq("creado_por", usuarioId)
      .neq("asignado_id", usuarioId)
      .order("vence_en")
      .limit(MAXIMO),
    getPersonasAsignables(),
  ]);
  if (error) {
    console.error("getTareasAsignadas:", error.code);
    throw new Error("tareas");
  }
  const tareas = conNombre(((data ?? []) as Fila[]).map(aTarea), personas);
  const abierta = (t: Tarea) => t.estado === "pendiente" || t.estado === "bloqueada";
  return [...tareas.filter(abierta), ...tareas.filter((t) => !abierta(t))];
}

// ---------------------------------------------------------------------
// Habilitar tareas vencidas (permiso perfiles.habilita_vencidas, admin o no)
// ---------------------------------------------------------------------

// ¿Quien mira tiene el permiso? Consulta aparte (y no en getUsuarioActual):
// si la base todavía no tiene la migración, falla sola sin romper el login.
// La base lo vuelve a controlar en cada acción.
export const puedeHabilitarVencidas = cache(async (usuario: Usuario): Promise<boolean> => {
  if (!usuario.activo || usuario.debeCambiarClave) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.from("perfiles").select("habilita_vencidas").eq("id", usuario.id).maybeSingle();
  if (error) return false;
  return Boolean(data?.habilita_vencidas);
});

export type TareaParaHabilitar = {
  id: number;
  titulo: string;
  asignadoNombre: string;
  estado: EstadoTarea;
  motivoBloqueo: string | null;
  venceEn: string;
  habilitadaHasta: string | null;
  habilitaciones: number;
  completadaEn: null; // siempre abiertas (para usar los mismos cálculos de tiempo)
};

// Las vencidas abiertas de las demás personas activas, por tareas_para_habilitar
// (un no admin con el permiso no puede leer la tabla de tareas de otros).
export const getTareasParaHabilitar = cache(async (): Promise<TareaParaHabilitar[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tareas_para_habilitar");
  if (error) throw new Error(`tareas_para_habilitar: ${error.code}`);
  return ((data ?? []) as Record<string, unknown>[]).map((f) => ({
    id: Number(f.id),
    titulo: f.titulo as string,
    asignadoNombre: (f.asignado_nombre as string | null) || "—",
    estado: f.estado as EstadoTarea,
    motivoBloqueo: f.motivo_bloqueo as string | null,
    venceEn: f.vence_en as string,
    habilitadaHasta: f.habilitada_hasta as string | null,
    habilitaciones: Number(f.habilitaciones ?? 0),
    completadaEn: null,
  }));
});

// Todas, para el registro por persona.
export async function getTodasLasTareas(): Promise<{ tareas: TareaConPersona[]; personas: Persona[] }> {
  const supabase = await createClient();
  const [{ data, error }, personas] = await Promise.all([
    supabase.from("tareas").select(COLUMNAS).order("vence_en").limit(5000),
    getPersonas(),
  ]);
  if (error) {
    console.error("getTodasLasTareas:", error.code);
    throw new Error("tareas");
  }
  return { tareas: conNombre(((data ?? []) as Fila[]).map(aTarea), personas), personas };
}

// ---------------------------------------------------------------------
// Avisos para "Notificaciones del día" (se calculan al abrir la pantalla)
// ---------------------------------------------------------------------

export type AvisosTareas = {
  porVencer: Tarea[]; // mías, abiertas, la fecha límite actual (original o nueva) vence en 24 h o menos
  vencidas: Tarea[]; // mías, bloqueadas por plazo (solo si no soy admin: a un admin le salen en vencidasAdmin)
  habilitadas: Tarea[]; // mías, vencidas con una nueva fecha vigente (y que todavía no está por vencer)
  vencidasAdmin: TareaConPersona[]; // de todos, abiertas y vencidas (habilitadas o no)
  tardeAdmin: TareaConPersona[]; // de todos, completadas tarde en las últimas 24 h
  paraHabilitar: TareaParaHabilitar[]; // no admin con el permiso: las bloqueadas por plazo de otros
  // Las PROPIAS que vencen hoy y las vencidas, para la línea del inicio. Se
  // cuentan todas, leídas o no: es un resumen, no una notificación.
  vencimientos: Vencimientos;
};

export const SIN_AVISOS: AvisosTareas = {
  porVencer: [],
  vencidas: [],
  habilitadas: [],
  vencidasAdmin: [],
  tardeAdmin: [],
  paraHabilitar: [],
  vencimientos: { hoy: 0, vencidas: 0 },
};

export async function avisosDeTareas(
  usuarioId: string,
  esAdmin: boolean,
  habilitaVencidas: boolean,
  ahora: Date,
): Promise<AvisosTareas> {
  const supabase = await createClient();
  const enUnDia = new Date(ahora.getTime() + DIA).toISOString();
  const haceUnDia = new Date(ahora.getTime() - DIA).toISOString();

  // Las mías abiertas con la fecha original en menos de 24 h: entran las por
  // vencer, las vencidas y las habilitadas (su fecha original ya pasó).
  const mias = supabase
    .from("tareas")
    .select(COLUMNAS)
    .eq("asignado_id", usuarioId)
    .in("estado", ["pendiente", "bloqueada"])
    .lte("vence_en", enUnDia)
    .order("vence_en")
    .limit(100);
  const vencidasTodos = esAdmin
    ? supabase
        .from("tareas")
        .select(COLUMNAS)
        .in("estado", ["pendiente", "bloqueada"])
        .lt("vence_en", ahora.toISOString())
        .order("vence_en")
        .limit(100)
    : null;
  // "Más tarde que su plazo" compara dos columnas: la API no lo deja
  // filtrar, así que se traen las completadas del último día y se filtra acá.
  const completadasHoy = esAdmin
    ? supabase
        .from("tareas")
        .select(COLUMNAS)
        .eq("estado", "completada")
        .gte("completada_en", haceUnDia)
        .order("completada_en", { ascending: false })
        .limit(100)
    : null;

  const [rMias, rVencidas, rCompletadas, personas, paraHabilitar] = await Promise.all([
    mias,
    vencidasTodos,
    completadasHoy,
    esAdmin ? getPersonas() : Promise.resolve([] as Persona[]),
    // Un admin ya las ve todas en vencidasAdmin; un no admin con el permiso,
    // por la función de la base (no puede leer las tareas de otros).
    !esAdmin && habilitaVencidas ? getTareasParaHabilitar() : Promise.resolve([] as TareaParaHabilitar[]),
  ]);
  const error = rMias.error ?? rVencidas?.error ?? rCompletadas?.error;
  if (error) throw new Error(`tareas: ${error.code}`);

  const propias = ((rMias.data ?? []) as Fila[]).map(aTarea);
  const vencidasAdmin = conNombre(((rVencidas?.data ?? []) as Fila[]).map(aTarea).filter((t) => estaVencida(t, ahora)), personas);
  const tardeAdmin = conNombre(
    ((rCompletadas?.data ?? []) as Fila[]).map(aTarea).filter((t) => completadaTardeVisible(t, ahora)),
    personas,
  );

  return {
    porVencer: propias.filter((t) => estaPorVencer(t, ahora)),
    // A un admin, sus propias vencidas ya le aparecen en la lista de admin
    // (con su nombre): no se repiten.
    vencidas: esAdmin ? [] : propias.filter((t) => estaBloqueadaPorPlazo(t, ahora)),
    habilitadas: propias.filter((t) => estaHabilitada(t, ahora) && !estaPorVencer(t, ahora)),
    vencidasAdmin,
    tardeAdmin,
    // Solo las que traban a alguien (las ya habilitadas no avisan).
    paraHabilitar: paraHabilitar.filter((t) => estaBloqueadaPorPlazo(t, ahora)),
    vencimientos: clasificarVencimientos(propias, ahora),
  };
}

export const cantidadAvisos = (a: AvisosTareas) =>
  a.porVencer.length +
  a.vencidas.length +
  a.habilitadas.length +
  a.vencidasAdmin.length +
  a.tardeAdmin.length +
  a.paraHabilitar.length;

// Cuántas tareas tienen mensajes nuevos para quien mira (el número del menú,
// la campana y la tarjeta del día). Se trae solo lo justo y se compara acá:
// la API no compara dos columnas. Con `cache`, el menú y la tarjeta, que se
// arman en el mismo pedido, consultan la base una sola vez. Si falla, 0.
// Quien asigna sin ser admin (`asignaTareas`) suma también las que creó.
export const contarTareasConMensajesNuevos = cache(
  async (usuarioId: string, esAdmin: boolean, asignaTareas = false): Promise<ConteoMensajesNuevos> => {
    const supabase = await createClient();
    let pedido = supabase
      .from("tareas")
      .select("asignado_id, creado_por, ultimo_mensaje_en, ultimo_mensaje_de, visto_por_asignado_en, visto_por_admin_en, visto_por_asignador_en")
      .not("ultimo_mensaje_de", "is", null)
      // Si hay más filas que el tope, que queden las de mensajes más nuevos.
      .order("ultimo_mensaje_en", { ascending: false })
      .limit(MAXIMO);
    // Un empleado solo recibe las suyas (RLS); el filtro lo deja explícito.
    if (!esAdmin) pedido = asignaTareas ? pedido.or(`asignado_id.eq.${usuarioId},creado_por.eq.${usuarioId}`) : pedido.eq("asignado_id", usuarioId);
    const { data, error } = await pedido;
    if (error) {
      console.error("contarTareasConMensajesNuevos:", error.code);
      return { mias: 0, admin: 0, asignadas: 0 };
    }
    return contarMensajesNuevos(
      (data ?? []).map((f) => ({
        asignadoId: f.asignado_id as string,
        creadoPorId: f.creado_por as string | null,
        ultimoMensajeEn: f.ultimo_mensaje_en as string | null,
        ultimoMensajeDe: f.ultimo_mensaje_de as Tarea["ultimoMensajeDe"],
        vistoPorAsignadoEn: f.visto_por_asignado_en as string | null,
        vistoPorAdminEn: f.visto_por_admin_en as string | null,
        vistoPorAsignadorEn: f.visto_por_asignador_en as string | null,
      })),
      usuarioId,
      esAdmin,
      asignaTareas,
    );
  },
);
