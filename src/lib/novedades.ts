import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuarioHabilitado, type Usuario } from "@/lib/auth";
import { contarRespuestasNuevas } from "@/lib/consultas";
import { contarAvisosDirectos } from "@/lib/avisos-directos";
import { estaEnInicio, hoyAR, proximas } from "@/lib/novedades/fechas";
import {
  avisosDeTareas,
  cantidadAvisos,
  contarTareasConMensajesNuevos,
  puedeAsignarTareas,
  puedeHabilitarVencidas,
  SIN_AVISOS,
  type AvisosTareas,
} from "@/lib/tareas";
import {
  claveCumple,
  claveCumplePropio,
  claveEfemeride,
  claveHoraExtra,
  claveInasistencia,
  clavePermisoHoras,
  claveTareaHabilitada,
  claveTareaPorVencer,
  claveTareaTarde,
  claveTareaVencida,
  claveVacaciones,
} from "@/lib/novedades/avisos";
import { avisosDeHorasExtra, SIN_AVISOS_HORAS_EXTRA } from "@/lib/horas-extra";
import { avisosDeInasistencias } from "@/lib/inasistencias";
import { SIN_AVISOS_INASISTENCIAS, type AvisoInasistencia, type AvisosInasistencias } from "@/lib/inasistencias/avisos";
import type { AvisosHorasExtra } from "@/lib/horas-extra/tipos";
import { avisosDePermisos } from "@/lib/permisos-horas";
import type { AvisosPermisos } from "@/lib/permisos-horas/avisos";
import { avisosDeVacaciones } from "@/lib/vacaciones";
import { SIN_AVISOS_VACACIONES, type AvisoVacaciones, type AvisosVacaciones } from "@/lib/vacaciones/avisos";
import type { ConteoMensajesNuevos } from "@/lib/tareas/mensajes";

// Lecturas de Novedades. Qué filas devuelve la base lo decide RLS: un
// empleado activo ve solo comunicados publicados y efemérides activas, y la
// tabla de cumpleaños no la puede leer (los ve por cumpleanos_proximos).
// Nunca se loguean textos ni nombres: solo códigos de error.

export type EstadoComunicado = "borrador" | "publicado" | "archivado";

export type Comunicado = {
  id: number;
  titulo: string;
  cuerpo: string;
  enlace: string | null;
  pideConfirmacion: boolean;
  estado: EstadoComunicado;
  importante: boolean; // etiqueta roja y primero en el inicio (F2 de Baltazar)
  destacarHasta: string | null; // "AAAA-MM-DD" (día de Argentina)
  publicadoEn: string | null;
  autorNombre: string | null;
  creadoEn: string;
  leidoEn: string | null; // de quien mira (null = no lo leyó / no confirmó)
};

export type Efemeride = {
  id: number;
  dia: number;
  mes: number;
  titulo: string;
  descripcion: string | null;
  enlace: string | null;
  activa: boolean;
};

// esMio: es el cumpleaños de quien mira (lo dice la base; no devuelve ids).
export type CumpleProximo = { nombre: string; dia: number; mes: number; faltan: number; esMio: boolean };

const COLUMNAS_COMUNICADO =
  "id, titulo, cuerpo, enlace, pide_confirmacion, importante, estado, destacar_hasta, publicado_en, autor_nombre, creado_en";

type FilaComunicado = {
  id: number;
  titulo: string;
  cuerpo: string;
  enlace: string | null;
  pide_confirmacion: boolean;
  importante: boolean;
  estado: string;
  destacar_hasta: string | null;
  publicado_en: string | null;
  autor_nombre: string | null;
  creado_en: string;
};

const aComunicado = (f: FilaComunicado, leidoEn: string | null = null): Comunicado => ({
  id: Number(f.id),
  titulo: f.titulo,
  cuerpo: f.cuerpo,
  enlace: f.enlace,
  pideConfirmacion: f.pide_confirmacion,
  importante: Boolean(f.importante),
  estado: f.estado as EstadoComunicado,
  destacarHasta: f.destacar_hasta,
  publicadoEn: f.publicado_en,
  autorNombre: f.autor_nombre,
  creadoEn: f.creado_en,
  leidoEn,
});

const aEfemeride = (f: Efemeride & { id: number | string }): Efemeride => ({
  id: Number(f.id),
  dia: Number(f.dia),
  mes: Number(f.mes),
  titulo: f.titulo,
  descripcion: f.descripcion,
  enlace: f.enlace,
  activa: f.activa,
});

// Para las páginas de novedades: exige interno activo sin contraseña provisoria.
export async function usuarioParaNovedades(): Promise<Usuario> {
  return exigirUsuarioHabilitado();
}

// ¿Quien mira recibe comunicados? Los externos nunca; los admins siempre ven
// todos (para poder supervisar). Si la base todavía no tiene la migración,
// devuelve true para no romper la pantalla.
export async function puedeRecibirComunicados(usuario: Usuario): Promise<boolean> {
  if (!usuario.activo || usuario.esExterno) return false;
  if (usuario.esAdmin) return true;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("perfiles")
    .select("recibe_comunicados")
    .eq("id", usuario.id)
    .maybeSingle();
  if (error) return true;
  return data?.recibe_comunicados !== false;
}

// Mis lecturas (comunicado -> cuándo), para marcar "Nuevo" / "Leído".
async function misLecturas(usuarioId: string): Promise<Map<number, string>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comunicado_lecturas")
    .select("comunicado_id, leido_en")
    .eq("perfil_id", usuarioId);
  if (error) throw new Error(`comunicado_lecturas: ${error.code}`);
  return new Map((data ?? []).map((l) => [Number(l.comunicado_id), l.leido_en as string]));
}

async function comunicadosPublicados(desde?: string): Promise<FilaComunicado[]> {
  const supabase = await createClient();
  let pedido = supabase
    .from("comunicados")
    .select(COLUMNAS_COMUNICADO)
    .eq("estado", "publicado")
    .order("publicado_en", { ascending: false })
    .limit(100);
  // Para el inicio: los destacados hasta hoy y, además, los que piden
  // confirmación (no se van hasta que la persona confirma; F2 de Baltazar).
  if (desde) pedido = pedido.or(`destacar_hasta.gte.${desde},pide_confirmacion.eq.true`);
  const { data, error } = await pedido;
  if (error) throw new Error(`comunicados: ${error.code}`);
  return (data ?? []) as FilaComunicado[];
}

async function efemeridesActivas(): Promise<Efemeride[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("efemerides")
    .select("id, dia, mes, titulo, descripcion, enlace, activa")
    .eq("activa", true)
    .order("mes")
    .order("dia");
  if (error) throw new Error(`efemerides: ${error.code}`);
  return (data ?? []).map(aEfemeride);
}

async function cumpleanosProximos(dias: number): Promise<CumpleProximo[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cumpleanos_proximos", { p_dias: dias });
  if (error) throw new Error(`cumpleanos_proximos: ${error.code}`);
  return ((data ?? []) as (Omit<CumpleProximo, "esMio"> & { es_mio?: boolean })[]).map((c) => ({
    nombre: c.nombre,
    dia: Number(c.dia),
    mes: Number(c.mes),
    faltan: Number(c.faltan),
    esMio: Boolean(c.es_mio),
  }));
}

// Si una lectura falla, se usa el valor de reserva y se avisa (sin cortar
// el resto ni romper la página).
async function seguro<T>(promesa: Promise<T>, reserva: T, nombre: string): Promise<{ valor: T; fallo: boolean }> {
  try {
    return { valor: await promesa, fallo: false };
  } catch (e) {
    console.error(`novedades/${nombre}:`, e instanceof Error ? e.message : "error");
    return { valor: reserva, fallo: true };
  }
}

export type DatosHoy = {
  hoy: string;
  ahora: string; // el instante con que se calcularon "vencida", "por vencer" y las claves (ISO)
  cumpleanos: CumpleProximo[];
  efemerides: Efemeride[];
  comunicados: Comunicado[];
  respuestasNuevas: number;
  tareas: AvisosTareas; // por vencer, vencidas y (admins) completadas tarde
  mensajesTareas: ConteoMensajesNuevos; // tareas con mensajes nuevos en el chat (mías / de otros, para admins / de las que asigné)
  horasExtra: AvisosHorasExtra;
  inasistencias: AvisosInasistencias; // admins: avisos por resolver; quien avisó: resoluciones y certificados pedidos
  permisos: AvisosPermisos; // permisos por horas: lo mismo que inasistencias
  avisosDirectos: number; // por atender; solo la cantidad, sin títulos ni nombres
  vacaciones: AvisosVacaciones; // admins: pedidos por resolver; el dueño: lo resuelto o cargado
  fallo: boolean; // alguna lectura no se pudo hacer
};

// Todo lo de "Notificaciones del día", en paralelo. Con `cache`, si en el
// mismo pedido se pinta en dos lugares (columna del día, inicio y contador
// de la campana) la base se consulta una sola vez.
// Solo trae lo que todavía no leíste: lo leído sale de la tarjeta y de la
// campana (pedido de Agustín, 27/11). Sigue estando en su pantalla.
export async function getDatosHoy(usuario: Usuario): Promise<DatosHoy> {
  const [habilita, asignaTareas] = await Promise.all([puedeHabilitarVencidas(usuario), puedeAsignarTareas(usuario)]);
  return datosHoyDe(usuario.id, usuario.esAdmin, habilita, asignaTareas);
}

// Las claves de lo que se puede marcar leído (ver lib/novedades/avisos.ts).
// La tarjeta usa las mismas funciones con el mismo `ahora`.
export function clavesDeHoy(
  d: Pick<DatosHoy, "hoy" | "ahora" | "cumpleanos" | "efemerides" | "tareas" | "horasExtra" | "inasistencias" | "permisos" | "vacaciones">,
): string[] {
  const ahora = new Date(d.ahora);
  const { porVencer, vencidas, habilitadas, vencidasAdmin, tardeAdmin, paraHabilitar } = d.tareas;
  const { pendientesRendir, resolucionesUsuario, pendientesAdmin, rendicionesRecientes } = d.horasExtra;
  return [
    ...porVencer.map(claveTareaPorVencer),
    ...[...vencidas, ...vencidasAdmin, ...paraHabilitar].map((t) => claveTareaVencida(t, ahora)),
    ...habilitadas.map(claveTareaHabilitada),
    ...tardeAdmin.map(claveTareaTarde),
    ...pendientesRendir.map((h) => claveHoraExtra(h.id, "aprobada", h.actualizadoEn)),
    ...resolucionesUsuario.map((h) => claveHoraExtra(h.id, h.estado, h.actualizadoEn)),
    ...pendientesAdmin.map((h) => claveHoraExtra(h.id, "pendiente", h.creadoEn)),
    ...rendicionesRecientes.map((h) => claveHoraExtra(h.id, "rendida", h.rendidaEn ?? h.actualizadoEn)),
    // El "N por resolver" de los admins no lleva clave: sigue hasta que se resuelven.
    ...d.inasistencias.propios.map(claveDeInasistencia),
    ...d.permisos.propios.map((a) => clavePermisoHoras(a.id, a.tipo, a.instante)),
    ...d.vacaciones.propios.map(claveDeVacaciones),
    ...d.efemerides.map((e) => claveEfemeride(e.id, d.hoy)),
    ...d.cumpleanos.map((c) => claveDeCumple(c, d.hoy)),
  ];
}

export const claveDeInasistencia = (a: AvisoInasistencia) => claveInasistencia(a.id, a.tipo, a.instante);

export const claveDeVacaciones = (a: AvisoVacaciones) => claveVacaciones(a.id, a.estado, a.instante);

export const claveDeCumple = (c: CumpleProximo, hoy: string) => (c.esMio ? claveCumplePropio(hoy) : claveCumple(hoy, c.nombre));

// Cuáles de estas claves ya leyó quien mira (RLS: solo las suyas).
async function avisosLeidos(claves: string[]): Promise<Set<string>> {
  if (claves.length === 0) return new Set();
  const supabase = await createClient();
  const { data, error } = await supabase.from("avisos_leidos").select("clave").in("clave", claves);
  if (error) throw new Error(`avisos_leidos: ${error.code}`);
  return new Set((data ?? []).map((f) => f.clave as string));
}

const SIN_MENSAJES: ConteoMensajesNuevos = { mias: 0, admin: 0, asignadas: 0 };

const datosHoyDe = cache(async (usuarioId: string, esAdmin: boolean, habilita: boolean, asignaTareas: boolean): Promise<DatosHoy> => {
  const hoy = hoyAR();
  const ahora = new Date();
  const [cumples, efes, coms, lecturas, respuestas, tareas, mensajes, horasExtra, inasistencias, permisos, directos, vacaciones] = await Promise.all([
    seguro(cumpleanosProximos(0), [], "cumpleanos"),
    seguro(efemeridesActivas(), [], "efemerides"),
    seguro(comunicadosPublicados(hoy), [], "comunicados"),
    seguro(misLecturas(usuarioId), new Map<number, string>(), "lecturas"),
    // contarRespuestasNuevas ya atrapa sus errores y devuelve 0.
    seguro(contarRespuestasNuevas(usuarioId), 0, "consultas"),
    // Tareas: "vencida" y "por vencer" se calculan con la hora de este pedido.
    seguro(avisosDeTareas(usuarioId, esAdmin, habilita, ahora), SIN_AVISOS, "tareas"),
    // contarTareasConMensajesNuevos ya atrapa sus errores y devuelve ceros.
    seguro(contarTareasConMensajesNuevos(usuarioId, esAdmin, asignaTareas), SIN_MENSAJES, "mensajes-tareas"),
    seguro(avisosDeHorasExtra(usuarioId, esAdmin, ahora), SIN_AVISOS_HORAS_EXTRA, "horas-extra"),
    seguro(avisosDeInasistencias(usuarioId, esAdmin, ahora), SIN_AVISOS_INASISTENCIAS, "inasistencias"),
    // avisosDePermisos ya atrapa sus errores.
    seguro(avisosDePermisos(usuarioId, esAdmin, ahora), { pendientesAdmin: 0, propios: [] }, "permisos"),
    // contarAvisosDirectos ya atrapa sus errores y devuelve 0.
    seguro(contarAvisosDirectos(), 0, "avisos-directos"),
    seguro(avisosDeVacaciones(usuarioId, esAdmin, ahora), SIN_AVISOS_VACACIONES, "vacaciones"),
  ]);

  const todo = {
    hoy,
    ahora: ahora.toISOString(),
    cumpleanos: cumples.valor,
    efemerides: proximas(efes.valor, hoy, 0),
    tareas: tareas.valor,
    horasExtra: horasExtra.valor,
    inasistencias: inasistencias.valor,
    permisos: permisos.valor,
    vacaciones: vacaciones.valor,
  };
  // Si no se pueden leer los avisos leídos, se muestran todos (no se esconde nada).
  const leidas = await seguro(avisosLeidos(clavesDeHoy(todo)), new Set<string>(), "avisos-leidos");
  const nueva = (clave: string) => !leidas.valor.has(clave);
  const { porVencer, vencidas, habilitadas, vencidasAdmin, tardeAdmin, paraHabilitar } = tareas.valor;

  return {
    hoy,
    ahora: todo.ahora,
    cumpleanos: todo.cumpleanos.filter((c) => nueva(claveDeCumple(c, hoy))),
    efemerides: todo.efemerides.filter((e) => nueva(claveEfemeride(e.id, hoy))),
    // Un comunicado leído (abierto o, si pide confirmación, confirmado) ya no
    // avisa; uno que pide confirmación sigue hasta confirmarlo. Los importantes, primero.
    comunicados: coms.valor
      .map((f) => aComunicado(f, lecturas.valor.get(Number(f.id)) ?? null))
      .filter((c) => estaEnInicio(c, hoy, c.leidoEn))
      .sort((a, b) => Number(b.importante) - Number(a.importante)),
    respuestasNuevas: respuestas.valor,
    tareas: {
      porVencer: porVencer.filter((t) => nueva(claveTareaPorVencer(t))),
      vencidas: vencidas.filter((t) => nueva(claveTareaVencida(t, ahora))),
      habilitadas: habilitadas.filter((t) => nueva(claveTareaHabilitada(t))),
      vencidasAdmin: vencidasAdmin.filter((t) => nueva(claveTareaVencida(t, ahora))),
      tardeAdmin: tardeAdmin.filter((t) => nueva(claveTareaTarde(t))),
      paraHabilitar: paraHabilitar.filter((t) => nueva(claveTareaVencida(t, ahora))),
      vencimientos: tareas.valor.vencimientos,
    },
    mensajesTareas: mensajes.valor,
    horasExtra: {
      resolucionesUsuario: horasExtra.valor.resolucionesUsuario.filter((h) =>
        nueva(claveHoraExtra(h.id, h.estado, h.actualizadoEn)),
      ),
      pendientesRendir: horasExtra.valor.pendientesRendir.filter((h) =>
        nueva(claveHoraExtra(h.id, "aprobada", h.actualizadoEn)),
      ),
      mensajesNuevosMios: horasExtra.valor.mensajesNuevosMios,
      pendientesAdmin: horasExtra.valor.pendientesAdmin.filter((h) =>
        nueva(claveHoraExtra(h.id, "pendiente", h.creadoEn)),
      ),
      rendicionesRecientes: horasExtra.valor.rendicionesRecientes.filter((h) =>
        nueva(claveHoraExtra(h.id, "rendida", h.rendidaEn ?? h.actualizadoEn)),
      ),
      mensajesNuevosAdmin: horasExtra.valor.mensajesNuevosAdmin,
    },
    inasistencias: {
      pendientesAdmin: inasistencias.valor.pendientesAdmin,
      propios: inasistencias.valor.propios.filter((a) => nueva(claveDeInasistencia(a))),
    },
    permisos: {
      pendientesAdmin: permisos.valor.pendientesAdmin,
      propios: permisos.valor.propios.filter((a) => nueva(clavePermisoHoras(a.id, a.tipo, a.instante))),
    },
    avisosDirectos: directos.valor,
    vacaciones: {
      pendientesAdmin: vacaciones.valor.pendientesAdmin,
      propios: vacaciones.valor.propios.filter((a) => nueva(claveDeVacaciones(a))),
    },
    fallo: cumples.fallo || efes.fallo || coms.fallo || lecturas.fallo || tareas.fallo || horasExtra.fallo || inasistencias.fallo || permisos.fallo || vacaciones.fallo,
  };
});

// Cuántas notificaciones hay hoy (el número de la campana).
export function cantidadHoy(d: DatosHoy): number {
  return (
    d.cumpleanos.length +
    d.efemerides.length +
    d.comunicados.length +
    (d.respuestasNuevas > 0 ? 1 : 0) +
    cantidadAvisos(d.tareas) + // una por tarea
    (d.mensajesTareas.mias > 0 ? 1 : 0) + // una fila de mensajes nuevos, como las respuestas de consultas
    (d.mensajesTareas.admin > 0 ? 1 : 0) +
    (d.mensajesTareas.asignadas > 0 ? 1 : 0) +
    d.horasExtra.pendientesRendir.length +
    d.horasExtra.resolucionesUsuario.length +
    d.horasExtra.pendientesAdmin.length +
    d.horasExtra.rendicionesRecientes.length +
    (d.horasExtra.mensajesNuevosMios > 0 ? 1 : 0) +
    (d.horasExtra.mensajesNuevosAdmin > 0 ? 1 : 0) +
    (d.inasistencias.pendientesAdmin > 0 ? 1 : 0) + // una fila de "N por resolver", como las respuestas de consultas
    d.inasistencias.propios.length + // una por cada resolución o certificado pedido
    (d.permisos.pendientesAdmin > 0 ? 1 : 0) +
    d.permisos.propios.length +
    (d.avisosDirectos > 0 ? 1 : 0) + // una sola fila, sin "Marcar leída"
    (d.vacaciones.pendientesAdmin > 0 ? 1 : 0) +
    d.vacaciones.propios.length
  );
}

export type DatosNovedades = {
  hoy: string;
  recibeComunicados: boolean;
  comunicados: Comunicado[];
  efemerides: (Efemeride & { fecha: string; faltan: number })[];
  cumpleanos: CumpleProximo[];
  fallo: boolean;
};

// /novedades: comunicados publicados y lo que viene en 30 días.
export async function getNovedades(usuario: Usuario): Promise<DatosNovedades> {
  const hoy = hoyAR();
  const [recibe, coms, lecturas, efes, cumples] = await Promise.all([
    seguro(puedeRecibirComunicados(usuario), true, "recibe-comunicados"),
    seguro(comunicadosPublicados(), [], "comunicados"),
    seguro(misLecturas(usuario.id), new Map<number, string>(), "lecturas"),
    seguro(efemeridesActivas(), [], "efemerides"),
    seguro(cumpleanosProximos(30), [], "cumpleanos"),
  ]);
  return {
    hoy,
    recibeComunicados: recibe.valor,
    comunicados: recibe.valor ? coms.valor.map((f) => aComunicado(f, lecturas.valor.get(Number(f.id)) ?? null)) : [],
    efemerides: proximas(efes.valor, hoy, 30),
    cumpleanos: cumples.valor,
    fallo: recibe.fallo || coms.fallo || lecturas.fallo || efes.fallo || cumples.fallo,
  };
}

// Un comunicado PUBLICADO (para cualquiera, también un admin). Si no existe,
// es un borrador o está archivado: null (la página da 404).
export async function getComunicadoPublicado(id: number, usuarioId: string): Promise<Comunicado | null> {
  const supabase = await createClient();
  const [{ data, error }, { data: lectura }] = await Promise.all([
    supabase.from("comunicados").select(COLUMNAS_COMUNICADO).eq("id", id).eq("estado", "publicado").maybeSingle(),
    supabase
      .from("comunicado_lecturas")
      .select("leido_en")
      .eq("comunicado_id", id)
      .eq("perfil_id", usuarioId)
      .maybeSingle(),
  ]);
  if (error) {
    console.error("getComunicadoPublicado:", id, error.code);
    return null;
  }
  if (!data) return null;
  return aComunicado(data as FilaComunicado, (lectura?.leido_en as string | undefined) ?? null);
}

// ---------------------------------------------------------------------
// Para los admins (RLS solo les da todo a ellos; igual las páginas llaman
// a exigirAdmin antes).
// ---------------------------------------------------------------------

export type Persona = { id: string; usuario: string; nombre: string };

export type ComunicadoAdmin = Comunicado & { leyeron: number; total: number };

// Usuarios internos activos (para cumpleaños y como fallback durante deploy).
async function personasInternasActivas(): Promise<Persona[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("perfiles")
    .select("id, usuario, nombre")
    .eq("activo", true)
    .eq("tipo", "interno")
    .order("nombre");
  if (error) throw new Error(`perfiles: ${error.code}`);
  return (data ?? []) as Persona[];
}

// Usuarios internos activos que reciben comunicados (para "3 de 5" y pendientes).
// Si la base todavía no tiene la migración de recibe_comunicados, cae a los internos activos.
async function personasParaComunicados(): Promise<Persona[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("perfiles")
    .select("id, usuario, nombre")
    .eq("activo", true)
    .eq("tipo", "interno")
    .eq("recibe_comunicados", true)
    .order("nombre");
  if (error) return personasInternasActivas();
  return (data ?? []) as Persona[];
}

export async function getComunicadosAdmin(): Promise<ComunicadoAdmin[]> {
  const supabase = await createClient();
  const [{ data, error }, { data: lecturas, error: errorLecturas }, personas] = await Promise.all([
    supabase.from("comunicados").select(COLUMNAS_COMUNICADO).order("creado_en", { ascending: false }).limit(200),
    supabase.from("comunicado_lecturas").select("comunicado_id, perfil_id"),
    personasParaComunicados().catch(() => [] as Persona[]),
  ]);
  if (error || errorLecturas) {
    console.error("getComunicadosAdmin:", error?.code ?? errorLecturas?.code);
    return [];
  }
  // "Leyeron" cuenta solo a los usuarios activos de hoy (igual que el total).
  const activos = new Set(personas.map((p) => p.id));
  const porComunicado = new Map<number, number>();
  for (const l of lecturas ?? []) {
    if (!activos.has(l.perfil_id as string)) continue;
    const id = Number(l.comunicado_id);
    porComunicado.set(id, (porComunicado.get(id) ?? 0) + 1);
  }
  return ((data ?? []) as FilaComunicado[]).map((f) => ({
    ...aComunicado(f),
    leyeron: porComunicado.get(Number(f.id)) ?? 0,
    total: activos.size,
  }));
}

export type DetalleComunicadoAdmin = {
  comunicado: Comunicado;
  leyeron: (Persona & { leidoEn: string })[];
  faltan: Persona[];
};

export async function getComunicadoAdmin(id: number): Promise<DetalleComunicadoAdmin | null> {
  const supabase = await createClient();
  const [{ data, error }, { data: lecturas, error: errorLecturas }, personas] = await Promise.all([
    supabase.from("comunicados").select(COLUMNAS_COMUNICADO).eq("id", id).maybeSingle(),
    supabase.from("comunicado_lecturas").select("perfil_id, leido_en").eq("comunicado_id", id),
    personasParaComunicados().catch(() => [] as Persona[]),
  ]);
  if (error || errorLecturas) {
    console.error("getComunicadoAdmin:", id, error?.code ?? errorLecturas?.code);
    return null;
  }
  if (!data) return null;
  const cuando = new Map((lecturas ?? []).map((l) => [l.perfil_id as string, l.leido_en as string]));
  return {
    comunicado: aComunicado(data as FilaComunicado),
    leyeron: personas
      .filter((p) => cuando.has(p.id))
      .map((p) => ({ ...p, leidoEn: cuando.get(p.id) as string }))
      .sort((a, b) => a.leidoEn.localeCompare(b.leidoEn)),
    faltan: personas.filter((p) => !cuando.has(p.id)),
  };
}

// Vista general de faltantes (F2 de Baltazar): cada persona activa con los
// comunicados publicados que piden confirmación y todavía no confirmó.
// Sin RPC nueva: un admin ya lee todas las lecturas por RLS.
export type PendientesPersona = Persona & { faltan: Pick<Comunicado, "id" | "titulo" | "importante" | "publicadoEn">[] };

export async function getPendientesConfirmacion(): Promise<{ personas: PendientesPersona[]; comunicados: number } | null> {
  const supabase = await createClient();
  const [{ data, error }, { data: lecturas, error: errorLecturas }, personas] = await Promise.all([
    supabase
      .from("comunicados")
      .select("id, titulo, importante, publicado_en")
      .eq("estado", "publicado")
      .eq("pide_confirmacion", true)
      .order("importante", { ascending: false })
      .order("publicado_en", { ascending: false })
      .limit(200),
    supabase.from("comunicado_lecturas").select("comunicado_id, perfil_id"),
    personasParaComunicados().catch(() => null),
  ]);
  if (error || errorLecturas || !personas) {
    console.error("getPendientesConfirmacion:", error?.code ?? errorLecturas?.code ?? "perfiles");
    return null;
  }
  const leyo = new Set((lecturas ?? []).map((l) => `${l.comunicado_id}:${l.perfil_id}`));
  const coms = (data ?? []).map((c) => ({
    id: Number(c.id),
    titulo: c.titulo as string,
    importante: Boolean(c.importante),
    publicadoEn: c.publicado_en as string | null,
  }));
  return {
    comunicados: coms.length,
    personas: personas.map((p) => ({ ...p, faltan: coms.filter((c) => !leyo.has(`${c.id}:${p.id}`)) })),
  };
}

export async function getEfemeridesAdmin(): Promise<Efemeride[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("efemerides")
    .select("id, dia, mes, titulo, descripcion, enlace, activa")
    .order("mes")
    .order("dia")
    .order("id");
  if (error) {
    console.error("getEfemeridesAdmin:", error.code);
    return [];
  }
  return (data ?? []).map(aEfemeride);
}

export type FilaCumple = Persona & { dia: number | null; mes: number | null };

// Todos los usuarios activos, con su cumpleaños si está cargado.
export async function getCumpleanosAdmin(): Promise<FilaCumple[]> {
  const supabase = await createClient();
  const [personas, { data, error }] = await Promise.all([
    personasInternasActivas().catch(() => null),
    supabase.from("cumpleanos").select("perfil_id, dia, mes"),
  ]);
  if (!personas || error) {
    console.error("getCumpleanosAdmin:", error?.code ?? "perfiles");
    return [];
  }
  const fechas = new Map((data ?? []).map((c) => [c.perfil_id as string, { dia: Number(c.dia), mes: Number(c.mes) }]));
  return personas.map((p) => ({ ...p, dia: fechas.get(p.id)?.dia ?? null, mes: fechas.get(p.id)?.mes ?? null }));
}
