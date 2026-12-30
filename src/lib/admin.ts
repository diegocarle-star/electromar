import "server-only";
import { createClient } from "@/lib/supabase/server";
import { hoyAR } from "@/lib/novedades/fechas";
import { resolverHorarioUsuario, type AsignacionBasica, type ResumenHorarioUsuario } from "@/lib/presencia/horario-usuario";

export type Opcion = { id: number; nombre: string };
export type ExternoItem = { id: number; nombre: string; activo: boolean };

export type FilaUsuario = {
  id: string;
  usuario: string;
  nombre: string;
  tipo: "interno" | "externo";
  externoId: number | null;
  externoNombre: string | null;
  esAdmin: boolean;
  activo: boolean;
  debeCambiarClave: boolean;
  veDatosSalud: boolean;
  cargaRecibos: boolean;
  habilitaVencidas: boolean;
  gestionaCoberturas: boolean;
  editaPrestadores: boolean;
  autorizaFormularios: boolean;
  asignaTareas: boolean;
  consultasExternos: boolean;
  recibeComunicados: boolean;
  asignables: string[]; // ids de las personas a las que puede asignarles tareas
  externosAsignados: number[]; // ids de las organizaciones externas que atiende
  areas: number[];
  herramientas: number[];
  horarioVigente: ResumenHorarioUsuario | null;
  horarioProximo: ResumenHorarioUsuario | null;
};

export type PersonaAsignable = Pick<FilaUsuario, "id" | "nombre" | "usuario" | "activo">;

// Todo lo que necesita el panel de administración. Solo devuelve datos si
// quien consulta es admin: lo garantiza RLS, no este código.
export async function getDatosAdmin() {
  const supabase = await createClient();
  const [
    perfiles,
    areas,
    herramientas,
    permisoRecibos,
    permisoVencidas,
    permisoCoberturas,
    permisoPrestadores,
    permisoFormularios,
    permisoAsignar,
    asignablesRes,
    permisoExternosRes,
    externosRes,
    responsablesExtRes,
    permisoComunicados,
    conArea,
    horariosRes,
    asignacionesRes,
  ] = await Promise.all([
    supabase
      .from("perfiles")
      .select(
        "id, usuario, nombre, rol, activo, debe_cambiar_clave, ve_datos_salud, perfil_areas(area_id), perfil_herramientas(herramienta_id)",
      )
      .order("nombre"),
    supabase.from("areas").select("id, nombre").order("nombre"),
    // Las herramientas "para todos" no se asignan persona por persona:
    // no tiene sentido mostrarlas como casillas. Tampoco las inactivas.
    supabase.from("herramientas").select("id, nombre").eq("activa", true).eq("para_todos", false).order("orden"),
    // "Puede cargar recibos" se lee aparte: si la base todavía no tiene la
    // migración de recibos, esta consulta falla sola y el panel sigue andando
    // (la casilla no se muestra).
    supabase.from("perfiles").select("id, carga_recibos"),
    // "Puede habilitar tareas vencidas", igual: aparte, por si falta la migración.
    supabase.from("perfiles").select("id, habilita_vencidas"),
    // "Gestiona coberturas especiales", igual (migración del 02/12).
    supabase.from("perfiles").select("id, gestiona_coberturas"),
    // "Puede editar prestadores", igual (migración del 15/12).
    supabase.from("perfiles").select("id, edita_prestadores"),
    // "Autoriza formularios de coberturas" (el médico), igual (migración del 15/12).
    supabase.from("perfiles").select("id, autoriza_formularios"),
    // "Puede asignar tareas" y su lista de personas (migración del 20/12), igual: aparte.
    supabase.from("perfiles").select("id, asigna_tareas"),
    supabase.from("tarea_asignables").select("asignador_id, persona_id"),
    // "Consultas a externos" y cuentas externas (migración 20261221120000), aparte.
    supabase.from("perfiles").select("id, tipo, externo_id, consultas_externos"),
    supabase.from("externos").select("id, nombre, activo").order("nombre"),
    supabase.from("externo_responsables").select("perfil_id, externo_id"),
    // "Recibe comunicados" (migración 20261223160000), aparte por si falta la migración.
    supabase.from("perfiles").select("id, recibe_comunicados"),
    // Para el aviso de borrar un área: TODAS las herramientas activas con área,
    // también las "para todos" (si se borra el área, esas también pasan a "General").
    supabase.from("herramientas").select("nombre, area_id").eq("activa", true).not("area_id", "is", null),
    // Horarios y asignaciones, aparte por si faltan las tablas en alguna base.
    supabase.from("horarios").select("id, nombre, archivado_en").order("nombre"),
    supabase.from("horario_asignaciones").select("perfil_id, horario_id, valid_from, valid_to"),
  ]);
  const horariosDisponible = !horariosRes.error && !asignacionesRes.error;
  const nombreHorario = new Map<number, string>();
  const horarios: Opcion[] = [];
  for (const h of (horariosRes.data ?? []) as { id: number; nombre: string; archivado_en: string | null }[]) {
    nombreHorario.set(h.id, h.nombre);
    if (h.archivado_en == null) horarios.push({ id: h.id, nombre: h.nombre });
  }
  const asignacionesPorPerfil = new Map<string, AsignacionBasica[]>();
  for (const a of (asignacionesRes.data ?? []) as {
    perfil_id: string;
    horario_id: number;
    valid_from: string;
    valid_to: string | null;
  }[]) {
    const lista = asignacionesPorPerfil.get(a.perfil_id) ?? [];
    lista.push({
      horarioId: a.horario_id,
      horarioNombre: nombreHorario.get(a.horario_id) ?? "",
      validFrom: String(a.valid_from).slice(0, 10),
      validTo: a.valid_to == null ? null : String(a.valid_to).slice(0, 10),
    });
    asignacionesPorPerfil.set(a.perfil_id, lista);
  }
  const hoy = hoyAR();
  const editaPrestadoresDisponible = !permisoPrestadores.error;
  const editanPrestadores = new Set(
    (permisoPrestadores.data ?? [])
      .filter((p: { edita_prestadores: boolean }) => p.edita_prestadores)
      .map((p: { id: string }) => p.id),
  );
  const autorizaFormulariosDisponible = !permisoFormularios.error;
  const autorizan = new Set(
    (permisoFormularios.data ?? [])
      .filter((p: { autoriza_formularios: boolean }) => p.autoriza_formularios)
      .map((p: { id: string }) => p.id),
  );
  const asignaTareasDisponible = !permisoAsignar.error && !asignablesRes.error;
  const asignan = new Set(
    (permisoAsignar.data ?? [])
      .filter((p: { asigna_tareas: boolean }) => p.asigna_tareas)
      .map((p: { id: string }) => p.id),
  );
  const asignablesPorPerfil = new Map<string, string[]>();
  for (const a of (asignablesRes.data ?? []) as { asignador_id: string; persona_id: string }[]) {
    const lista = asignablesPorPerfil.get(a.asignador_id) ?? [];
    lista.push(a.persona_id);
    asignablesPorPerfil.set(a.asignador_id, lista);
  }
  const gestionaCoberturasDisponible = !permisoCoberturas.error;
  const gestionan = new Set(
    (permisoCoberturas.data ?? [])
      .filter((p: { gestiona_coberturas: boolean }) => p.gestiona_coberturas)
      .map((p: { id: string }) => p.id),
  );
  const habilitaVencidasDisponible = !permisoVencidas.error;
  const habilitan = new Set(
    (permisoVencidas.data ?? [])
      .filter((p: { habilita_vencidas: boolean }) => p.habilita_vencidas)
      .map((p: { id: string }) => p.id),
  );
  const cargaRecibosDisponible = !permisoRecibos.error;
  const cargan = new Set(
    (permisoRecibos.data ?? []).filter((p: { carga_recibos: boolean }) => p.carga_recibos).map((p: { id: string }) => p.id),
  );
  const recibeComunicadosDisponible = !permisoComunicados.error;
  const sinComunicados = new Set(
    (permisoComunicados.data ?? [])
      .filter((p: { recibe_comunicados: boolean }) => p.recibe_comunicados === false)
      .map((p: { id: string }) => p.id),
  );
  const consultasExternosDisponible = !permisoExternosRes.error && !externosRes.error && !responsablesExtRes.error;
  const externos: ExternoItem[] = (externosRes.data ?? []).map((e) => ({
    id: Number(e.id),
    nombre: String(e.nombre),
    activo: Boolean(e.activo),
  }));
  const nombreExternoPorId = new Map<number, string>(externos.map((e) => [e.id, e.nombre]));
  const infoExternaPorPerfil = new Map<string, { tipo: "interno" | "externo"; externoId: number | null; consultasExternos: boolean }>();
  for (const r of (permisoExternosRes.data ?? []) as {
    id: string;
    tipo: string | null;
    externo_id: number | null;
    consultas_externos: boolean | null;
  }[]) {
    infoExternaPorPerfil.set(r.id, {
      tipo: r.tipo === "externo" ? "externo" : "interno",
      externoId: r.externo_id == null ? null : Number(r.externo_id),
      consultasExternos: r.consultas_externos === true,
    });
  }
  const externosAsignadosPorPerfil = new Map<string, number[]>();
  for (const r of (responsablesExtRes.data ?? []) as { perfil_id: string; externo_id: number }[]) {
    const lista = externosAsignadosPorPerfil.get(r.perfil_id) ?? [];
    lista.push(Number(r.externo_id));
    externosAsignadosPorPerfil.set(r.perfil_id, lista);
  }

  const usuarios: FilaUsuario[] = (perfiles.data ?? []).map((p) => {
    const { vigente, proximo } = resolverHorarioUsuario(asignacionesPorPerfil.get(p.id) ?? [], hoy);
    const infoExt = infoExternaPorPerfil.get(p.id);
    const tipo = infoExt?.tipo ?? "interno";
    const externoId = infoExt?.externoId ?? null;
    return {
      id: p.id,
      usuario: p.usuario,
      nombre: p.nombre ?? p.usuario,
      tipo,
      externoId,
      externoNombre: externoId != null ? (nombreExternoPorId.get(externoId) ?? null) : null,
      esAdmin: p.rol === "admin",
      activo: p.activo,
      debeCambiarClave: p.debe_cambiar_clave,
      veDatosSalud: p.ve_datos_salud,
      cargaRecibos: cargan.has(p.id),
      habilitaVencidas: habilitan.has(p.id),
      gestionaCoberturas: gestionan.has(p.id),
      editaPrestadores: editanPrestadores.has(p.id),
      autorizaFormularios: autorizan.has(p.id),
      asignaTareas: asignan.has(p.id),
      consultasExternos: infoExt?.consultasExternos ?? false,
      recibeComunicados: !sinComunicados.has(p.id),
      asignables: asignablesPorPerfil.get(p.id) ?? [],
      externosAsignados: externosAsignadosPorPerfil.get(p.id) ?? [],
      areas: (p.perfil_areas ?? []).map((a: { area_id: number }) => a.area_id),
      herramientas: (p.perfil_herramientas ?? []).map((h: { herramienta_id: number }) => h.herramienta_id),
      horarioVigente: vigente,
      horarioProximo: proximo,
    };
  });

  return {
    cargaRecibosDisponible,
    habilitaVencidasDisponible,
    gestionaCoberturasDisponible,
    editaPrestadoresDisponible,
    autorizaFormulariosDisponible,
    asignaTareasDisponible,
    consultasExternosDisponible,
    recibeComunicadosDisponible,
    horariosDisponible,
    usuarios,
    externos,
    areas: (areas.data ?? []) as Opcion[],
    herramientas: (herramientas.data ?? []) as Opcion[],
    horarios,
    herramientasConArea: (conArea.data ?? []).map((h: { nombre: string; area_id: number | null }) => ({
      nombre: h.nombre,
      areaId: h.area_id,
    })),
  };
}
