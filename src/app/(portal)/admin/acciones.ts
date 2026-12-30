"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/auth";
import { RE_USUARIO } from "@/lib/usuarios";
import { armarLote, generarClave, MAXIMO_LOTE } from "@/lib/alta-lote";
import { soloExistentes } from "@/lib/areas/reglas";
import { hoyAR } from "@/lib/novedades/fechas";
import { esFechaISO } from "@/lib/presencia/fechas";
import { resolverHorarioUsuario } from "@/lib/presencia/horario-usuario";
import { recalcularDiarioDesdeSeguro } from "@/lib/presencia";
import {
  codigoErrorAsignables,
  hayCambioAsignables,
  leerAsignables,
  textoErrorAsignables,
  type ResultadoAsignables,
} from "@/lib/usuarios/asignables";
import {
  codigoErrorResponsablesExternos,
  hayCambioResponsablesExternos,
  leerResponsablesExternos,
  textoErrorResponsablesExternos,
  type ResultadoResponsablesExternos,
} from "@/lib/usuarios/externos-responsables";

export type EstadoAdmin = { ok?: boolean; error?: string };

const numeros = (formData: FormData, campo: string) =>
  formData.getAll(campo).map(Number).filter((n) => Number.isInteger(n) && n > 0);

function parsearHorarioId(valor: FormDataEntryValue | null): { valido: boolean; id: number | null } {
  const texto = String(valor ?? "").trim();
  if (texto === "") return { valido: true, id: null };
  const n = Number(texto);
  return Number.isInteger(n) && n > 0 ? { valido: true, id: n } : { valido: false, id: null };
}

// "Puede asignar tareas" y a quiénes: se lee del formulario sin tocar la base.
function leerAsignablesDelFormulario(formData: FormData, propioId?: string): ResultadoAsignables {
  return leerAsignables({
    disponible: formData.get("asignaTareasDisponible") === "1",
    marcada: formData.get("asignaTareas") === "on",
    ids: formData.getAll("asignables").map(String),
    propioId,
  });
}

// Guarda el permiso y la lista en un solo paso (todo o nada, lo garantiza la base).
// Devuelve el texto para el admin si falló; en el log, solo el código.
async function guardarAsignables(
  perfilId: string,
  asignables: { puede: boolean; personas: string[] },
  donde: string,
): Promise<string | null> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("guardar_asignables", {
    p_perfil: perfilId,
    p_puede: asignables.puede,
    p_personas: asignables.personas,
  });
  if (!error) return null;
  const codigo = codigoErrorAsignables(error.message);
  console.error(`${donde} (guardar_asignables):`, codigo);
  return textoErrorAsignables(codigo);
}

function leerResponsablesExternosDelFormulario(formData: FormData): ResultadoResponsablesExternos {
  return leerResponsablesExternos({
    disponible: formData.get("consultasExternosDisponible") === "1",
    marcada: formData.get("consultasExternos") === "on",
    ids: formData.getAll("externosAsignados").map(String),
  });
}

async function guardarResponsablesExternos(
  perfilId: string,
  responsables: { puede: boolean; externos: number[] },
  donde: string,
): Promise<string | null> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("guardar_responsables_externos", {
    p_perfil: perfilId,
    p_puede: responsables.puede,
    p_externos: responsables.externos,
  });
  if (!error) return null;
  const codigo = codigoErrorResponsablesExternos(error.message);
  console.error(`${donde} (guardar_responsables_externos):`, codigo);
  return textoErrorResponsablesExternos(codigo);
}

// Llama a la Edge Function de Supabase, que es la única que puede crear
// usuarios o cambiarles el nombre de usuario o la contraseña. Viaja con la sesión del admin.
async function llamarFuncion(body: Record<string, unknown>): Promise<EstadoAdmin & { id?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke("admin-usuarios", { body });
  if (error) {
    console.error("admin-usuarios:", error.message);
    return { error: "No se pudo completar la operación. Probá de nuevo." };
  }
  return data?.ok ? { ok: true, id: data.id } : { error: data?.error ?? "No se pudo completar la operación." };
}

export async function crearUsuario(_prev: EstadoAdmin, formData: FormData): Promise<EstadoAdmin> {
  await exigirAdmin();

  const usuario = String(formData.get("usuario") ?? "").trim().toLowerCase();
  const nombre = String(formData.get("nombre") ?? "").trim();
  const clave = String(formData.get("clave") ?? "");

  if (!RE_USUARIO.test(usuario)) {
    return { error: "El usuario debe tener de 3 a 30 caracteres: letras minúsculas, números, punto o guion." };
  }
  if (nombre.length < 2) return { error: "Escribí el nombre de la persona." };
  if (clave.length < 10) return { error: "La contraseña provisoria debe tener al menos 10 caracteres." };

  const tipo = formData.get("tipo") === "externo" ? "externo" : "interno";

  if (tipo === "externo") {
    const externoId = Number(formData.get("externoId"));
    if (!Number.isInteger(externoId) || externoId <= 0) {
      return { error: "Elegí una organización externa válida." };
    }
    const supabase = await createClient();
    const { data: ext, error: errExt } = await supabase
      .from("externos")
      .select("id, activo")
      .eq("id", externoId)
      .maybeSingle();
    if (errExt || !ext || !ext.activo) {
      return { error: "Elegí una organización externa activa." };
    }

    const resultado = await llamarFuncion({
      accion: "crear",
      usuario,
      nombre,
      clave,
      esAdmin: false,
      areas: [],
      herramientas: [],
    });
    if (!resultado.ok || !resultado.id) return { error: resultado.error };

    const { error: errPerfil } = await supabase
      .from("perfiles")
      .update({
        tipo: "externo",
        externo_id: externoId,
        rol: "usuario",
        ve_datos_salud: false,
        carga_recibos: false,
        habilita_vencidas: false,
        gestiona_coberturas: false,
        edita_prestadores: false,
        autoriza_formularios: false,
        asigna_tareas: false,
        consultas_externos: false,
      })
      .eq("id", resultado.id);
    if (errPerfil) {
      console.error("crearUsuario (externo):", errPerfil.code ?? "sin_codigo");
      return { error: "Se creó el acceso, pero no se pudo vincular la organización externa. Abrí su ficha y guardala." };
    }

    revalidatePath("/admin/usuarios");
    revalidatePath("/consultas-externas");
    redirect("/admin/usuarios?ok=creado");
  }

  const horariosDisponible = formData.get("horariosDisponible") === "1";
  let horarioId: number | null = null;
  let horarioDesde = hoyAR();
  if (horariosDisponible) {
    const parsed = parsearHorarioId(formData.get("horarioId"));
    if (!parsed.valido) return { error: "Horario inválido." };
    horarioId = parsed.id;
    if (horarioId !== null) {
      horarioDesde = String(formData.get("horarioDesde") ?? "").trim() || hoyAR();
      if (!esFechaISO(horarioDesde)) return { error: "Elegí una fecha válida para el horario." };
    }
  }

  const asignables = leerAsignablesDelFormulario(formData);
  if ("error" in asignables) return { error: asignables.error };

  const respExternos = leerResponsablesExternosDelFormulario(formData);
  if ("error" in respExternos) return { error: respExternos.error };

  const resultado = await llamarFuncion({
    accion: "crear",
    usuario,
    nombre,
    clave,
    esAdmin: formData.get("esAdmin") === "on",
    areas: numeros(formData, "areas"),
    herramientas: numeros(formData, "herramientas"),
  });
  if (!resultado.ok) return { error: resultado.error };

  // Los permisos de datos de afiliados y de carga de recibos se guardan aparte
  // (pasan por RLS: solo admin).
  if (formData.get("veDatosSalud") === "on" && resultado.id) {
    const supabase = await createClient();
    await supabase.from("perfiles").update({ ve_datos_salud: true }).eq("id", resultado.id);
  }
  if (formData.get("cargaRecibosDisponible") === "1" && formData.get("cargaRecibos") === "on" && resultado.id) {
    const supabase = await createClient();
    const { error } = await supabase.from("perfiles").update({ carga_recibos: true }).eq("id", resultado.id);
    if (error) console.error("crearUsuario (carga_recibos):", error.code ?? "sin_codigo");
  }
  if (formData.get("habilitaVencidasDisponible") === "1" && formData.get("habilitaVencidas") === "on" && resultado.id) {
    const supabase = await createClient();
    const { error } = await supabase.from("perfiles").update({ habilita_vencidas: true }).eq("id", resultado.id);
    if (error) console.error("crearUsuario (habilita_vencidas):", error.code ?? "sin_codigo");
  }
  if (formData.get("gestionaCoberturasDisponible") === "1" && formData.get("gestionaCoberturas") === "on" && resultado.id) {
    const supabase = await createClient();
    const { error } = await supabase.from("perfiles").update({ gestiona_coberturas: true }).eq("id", resultado.id);
    if (error) console.error("crearUsuario (gestiona_coberturas):", error.code ?? "sin_codigo");
  }
  if (formData.get("editaPrestadoresDisponible") === "1" && formData.get("editaPrestadores") === "on" && resultado.id) {
    const supabase = await createClient();
    const { error } = await supabase.from("perfiles").update({ edita_prestadores: true }).eq("id", resultado.id);
    if (error) console.error("crearUsuario (edita_prestadores):", error.code ?? "sin_codigo");
  }
  if (formData.get("autorizaFormulariosDisponible") === "1" && formData.get("autorizaFormularios") === "on" && resultado.id) {
    const supabase = await createClient();
    const { error } = await supabase.from("perfiles").update({ autoriza_formularios: true }).eq("id", resultado.id);
    if (error) console.error("crearUsuario (autoriza_formularios):", error.code ?? "sin_codigo");
  }
  if (formData.get("recibeComunicadosDisponible") === "1" && formData.get("recibeComunicados") !== "on" && resultado.id) {
    const supabase = await createClient();
    const { error } = await supabase.from("perfiles").update({ recibe_comunicados: false }).eq("id", resultado.id);
    if (error) console.error("crearUsuario (recibe_comunicados):", error.code ?? "sin_codigo");
  }

  let fallaHorario = false;
  if (horariosDisponible && horarioId !== null && resultado.id) {
    const supabase = await createClient();
    const { error } = await supabase.rpc("horario_asignar", {
      p_perfiles: [resultado.id],
      p_area_id: null,
      p_horario_id: horarioId,
      p_desde: horarioDesde,
    });
    if (error) {
      console.error("crearUsuario (horario_asignar):", error.code ?? "sin_codigo");
      fallaHorario = true;
    } else {
      await recalcularDiarioDesdeSeguro([resultado.id], horarioDesde);
    }
  }

  // Después de los horarios: si falla uno, el otro se intenta igual y el aviso nombra lo que falló.
  let fallaAsignables = false;
  if ("puede" in asignables && asignables.puede && resultado.id) {
    fallaAsignables = (await guardarAsignables(resultado.id, asignables, "crearUsuario")) !== null;
  }

  let fallaExternos = false;
  if ("puede" in respExternos && respExternos.puede && resultado.id) {
    fallaExternos = (await guardarResponsablesExternos(resultado.id, respExternos, "crearUsuario")) !== null;
  }

  revalidatePath("/admin/usuarios");
  revalidatePath("/consultas-externas");
  if (fallaHorario && fallaAsignables) redirect("/admin/usuarios?ok=creado_sin_horario_ni_asignables");
  if (fallaHorario) redirect("/admin/usuarios?ok=creado_sin_horario");
  if (fallaAsignables) redirect("/admin/usuarios?ok=creado_sin_asignables");
  if (fallaExternos) redirect("/admin/usuarios?ok=creado_sin_externos");
  redirect("/admin/usuarios?ok=creado");
}

export type ResultadoLote = { nombre: string; usuario: string; clave?: string; error?: string };
export type EstadoLote = { error?: string; resultados?: ResultadoLote[] };

// Alta en lote: el servidor vuelve a armar la lista (no confía en la vista previa),
// inventa una contraseña provisoria por persona y crea las cuentas de a una con la
// misma Edge Function que el alta individual. Las contraseñas se devuelven una sola
// vez al admin que hizo el alta: no se guardan ni se escriben en ningún log.
export async function crearUsuariosEnLote(_prev: EstadoLote, formData: FormData): Promise<EstadoLote> {
  await exigirAdmin();

  const supabase = await createClient();
  const { data: perfiles, error } = await supabase.from("perfiles").select("usuario, nombre");
  if (error) {
    console.error("crearUsuariosEnLote (perfiles):", error.code ?? "sin_codigo");
    return { error: "No se pudo leer la lista de usuarios. Probá de nuevo." };
  }

  const lote = armarLote(
    String(formData.get("nombres") ?? ""),
    (perfiles ?? []).map((p) => p.usuario),
    (perfiles ?? []).flatMap((p) => (p.nombre ? [p.nombre] : [])),
  );
  if (lote.demasiados) return { error: `Son más de ${MAXIMO_LOTE} personas. Partí la lista en tandas.` };
  if (!lote.filas.some((f) => f.problema === null)) return { error: "No hay ninguna persona para crear." };

  const areas = numeros(formData, "areas");
  const herramientas = numeros(formData, "herramientas");
  const resultados: ResultadoLote[] = [];
  for (const { nombre, usuario, problema } of lote.filas) {
    if (problema) {
      resultados.push({ nombre, usuario, error: problema });
      continue;
    }
    const clave = generarClave((cantidad) => crypto.getRandomValues(new Uint8Array(cantidad)));
    const alta = await llamarFuncion({ accion: "crear", usuario, nombre, clave, esAdmin: false, areas, herramientas });
    resultados.push(alta.ok ? { nombre, usuario, clave } : { nombre, usuario, error: alta.error });
  }
  return { resultados };
}

export async function guardarUsuario(_prev: EstadoAdmin, formData: FormData): Promise<EstadoAdmin> {
  const yo = await exigirAdmin();

  const id = String(formData.get("id") ?? "");
  const nombre = String(formData.get("nombre") ?? "").trim();
  const usuarioNuevo = String(formData.get("usuario") ?? "").trim().toLowerCase();
  const esAdmin = formData.get("esAdmin") === "on";
  const activo = formData.get("activo") === "on";
  const veDatosSalud = formData.get("veDatosSalud") === "on";
  // Solo si la casilla estaba en pantalla (la base tiene la migración de recibos).
  const cargaRecibos = formData.get("cargaRecibosDisponible") === "1" ? formData.get("cargaRecibos") === "on" : null;
  // Igual con "Puede habilitar tareas vencidas" (migración del 27/11).
  const habilitaVencidas =
    formData.get("habilitaVencidasDisponible") === "1" ? formData.get("habilitaVencidas") === "on" : null;
  // Igual con "Gestiona coberturas especiales" (migración del 02/12).
  const gestionaCoberturas =
    formData.get("gestionaCoberturasDisponible") === "1" ? formData.get("gestionaCoberturas") === "on" : null;
  // Igual con "Puede editar prestadores" (migración del 15/12).
  const editaPrestadores =
    formData.get("editaPrestadoresDisponible") === "1" ? formData.get("editaPrestadores") === "on" : null;
  // Igual con "Autoriza formularios de coberturas" (el médico; migración del 15/12).
  const autorizaFormularios =
    formData.get("autorizaFormulariosDisponible") === "1" ? formData.get("autorizaFormularios") === "on" : null;
  // Igual con "Recibe comunicados de Novedades" (migración del 23/12).
  const recibeComunicados =
    formData.get("recibeComunicadosDisponible") === "1" ? formData.get("recibeComunicados") === "on" : null;
  const marcadas = numeros(formData, "areas");
  const herramientas = numeros(formData, "herramientas");

  if (nombre.length < 2) return { error: "Escribí el nombre de la persona." };
  const esMiFicha = id === yo.id;
  const tipo = formData.get("tipo") === "externo" ? "externo" : "interno";
  if (esMiFicha && tipo === "externo") {
    return { error: "No podés pasar tu propia cuenta a usuario externo." };
  }

  // Estas escrituras pasan por RLS: solo funcionan porque quien llama es admin.
  const supabase = await createClient();

  // Revisamos el usuario actual en la base: si el admin lo cambió, primero
  // validamos formato y recién cuando el resto de los campos está OK llamamos a
  // la Edge Function (actualiza auth.users.email y perfiles.usuario juntos).
  const { data: perfilActual, error: errorPerfilActual } = await supabase
    .from("perfiles")
    .select("usuario, tipo, externo_id, asigna_tareas, consultas_externos")
    .eq("id", id)
    .maybeSingle();
  if (errorPerfilActual || !perfilActual) {
    console.error("guardarUsuario (perfil):", errorPerfilActual?.code ?? "no_encontrado");
    return { error: "No se encontró el usuario. Volvé a la lista y probá de nuevo." };
  }
  const cambiaUsuario = usuarioNuevo !== "" && usuarioNuevo !== perfilActual.usuario;
  if (usuarioNuevo === "") {
    return { error: "Escribí el nombre de usuario." };
  }
  if (cambiaUsuario && !RE_USUARIO.test(usuarioNuevo)) {
    return { error: "El usuario debe tener de 3 a 30 caracteres: letras minúsculas, números, punto o guion." };
  }

  if (tipo === "externo") {
    const externoId = Number(formData.get("externoId"));
    if (!Number.isInteger(externoId) || externoId <= 0) {
      return { error: "Elegí una organización externa válida." };
    }
    const { data: ext, error: errExt } = await supabase
      .from("externos")
      .select("id, activo")
      .eq("id", externoId)
      .maybeSingle();
    if (errExt || !ext || (!ext.activo && Number(perfilActual.externo_id) !== externoId)) {
      return { error: "Elegí una organización externa activa." };
    }

    if (cambiaUsuario) {
      const resUsuario = await llamarFuncion({ accion: "usuario", id, usuario: usuarioNuevo });
      if (!resUsuario.ok) return { error: resUsuario.error };
    }

    if (perfilActual.asigna_tareas) {
      const errAsig = await guardarAsignables(id, { puede: false, personas: [] }, "guardarUsuario(externo)");
      if (errAsig) return { error: errAsig };
    }
    if (perfilActual.consultas_externos) {
      const errExtResp = await guardarResponsablesExternos(id, { puede: false, externos: [] }, "guardarUsuario(externo)");
      if (errExtResp) return { error: errExtResp };
    }

    const { data: asigHorarios } = await supabase
      .from("horario_asignaciones")
      .select("horario_id, valid_from, valid_to")
      .eq("perfil_id", id);
    if (asigHorarios && asigHorarios.length > 0) {
      const resuelto = resolverHorarioUsuario(
        asigHorarios.map((a) => ({
          horarioId: Number(a.horario_id),
          horarioNombre: "",
          validFrom: String(a.valid_from).slice(0, 10),
          validTo: a.valid_to == null ? null : String(a.valid_to).slice(0, 10),
        })),
        hoyAR(),
      );
      if (resuelto.vigente) {
        await supabase.rpc("horario_asignacion_anular", {
          p_perfil_id: id,
          p_valid_from: resuelto.vigente.validFrom,
        });
      }
    }

    const pasosExt = [
      await supabase.from("perfil_areas").delete().eq("perfil_id", id),
      await supabase.from("perfil_herramientas").delete().eq("perfil_id", id),
      await supabase
        .from("perfiles")
        .update({
          nombre,
          tipo: "externo",
          externo_id: externoId,
          rol: "usuario",
          activo,
          ve_datos_salud: false,
          carga_recibos: false,
          habilita_vencidas: false,
          gestiona_coberturas: false,
          edita_prestadores: false,
          autoriza_formularios: false,
          asigna_tareas: false,
          consultas_externos: false,
        })
        .eq("id", id),
    ];
    const falloExt = pasosExt.find((p) => p.error);
    if (falloExt) {
      console.error("guardarUsuario (externo):", falloExt.error?.message);
      return { error: "No se pudieron guardar los cambios del usuario externo." };
    }

    revalidatePath("/admin/usuarios");
    revalidatePath(`/admin/usuarios/${id}`);
    revalidatePath("/consultas-externas");
    revalidatePath("/externo");
    redirect("/admin/usuarios?ok=guardado");
  }

  // Se valida antes de escribir nada. En la ficha propia no se toca (la base tampoco lo permite).
  const asignables = esMiFicha ? { cambiar: false as const } : leerAsignablesDelFormulario(formData, id);
  if ("error" in asignables) return { error: asignables.error };

  const respExternos = esMiFicha ? { cambiar: false as const } : leerResponsablesExternosDelFormulario(formData);
  if ("error" in respExternos) return { error: respExternos.error };

  // En la ficha propia no se tocan rol, cuenta activa ni permisos: los cambia
  // otro admin. La base también lo impide (disparador bloquear_autoasignacion),
  // y así nadie se da a sí mismo "Puede cargar recibos" para leer recibos ajenos.
  const cambiosPerfil = esMiFicha
    ? { nombre }
    : {
        nombre,
        tipo: "interno",
        externo_id: null,
        rol: esAdmin ? "admin" : "usuario",
        activo,
        ve_datos_salud: veDatosSalud,
      };

  const horariosDisponible = formData.get("horariosDisponible") === "1";
  let horarioId: number | null = null;
  let horarioDesde = hoyAR();
  let vigenteActual: { horarioId: number; validFrom: string } | null = null;
  let quitarHorario = false;
  let asignarHorarioNuevo = false;

  if (horariosDisponible) {
    const parsed = parsearHorarioId(formData.get("horarioId"));
    if (!parsed.valido) return { error: "Horario inválido." };
    horarioId = parsed.id;

    const { data: asigData, error: asigErr } = await supabase
      .from("horario_asignaciones")
      .select("horario_id, valid_from, valid_to")
      .eq("perfil_id", id);
    if (asigErr) {
      console.error("guardarUsuario (horario_asignaciones):", asigErr.code ?? "sin_codigo");
      return { error: "No se pudo consultar el horario actual. Probá de nuevo." };
    }
    const resuelto = resolverHorarioUsuario(
      (asigData ?? []).map((a) => ({
        horarioId: Number(a.horario_id),
        horarioNombre: "",
        validFrom: String(a.valid_from).slice(0, 10),
        validTo: a.valid_to == null ? null : String(a.valid_to).slice(0, 10),
      })),
      hoyAR(),
    );
    vigenteActual = resuelto.vigente
      ? { horarioId: resuelto.vigente.horarioId, validFrom: resuelto.vigente.validFrom }
      : null;

    quitarHorario = horarioId === null && vigenteActual !== null;
    asignarHorarioNuevo = horarioId !== null && horarioId !== vigenteActual?.horarioId;
    if (asignarHorarioNuevo) {
      horarioDesde = String(formData.get("horarioDesde") ?? "").trim() || hoyAR();
      if (!esFechaISO(horarioDesde)) return { error: "Elegí una fecha válida para el horario." };
    }
  }
  // Las áreas se pueden borrar desde Usuarios (02/12): si otro admin borró una
  // mientras esta ficha estaba abierta, se guardan solo las que siguen existiendo.
  const existentes = await supabase.from("areas").select("id").in("id", marcadas.length ? marcadas : [0]);
  if (existentes.error) {
    console.error("guardarUsuario (areas):", existentes.error.message);
    return { error: "No se pudieron guardar todos los cambios. Revisá la ficha y guardá de nuevo." };
  }
  const areas = soloExistentes(marcadas, (existentes.data ?? []).map((a: { id: number }) => a.id));

  // Solo se llama a la base si cambió algo respecto de lo guardado. Se lee antes de escribir:
  // si falla la lectura, no se guardó nada todavía.
  let asignablesAGuardar: { puede: boolean; personas: string[] } | null = null;
  if ("puede" in asignables) {
    const [permiso, lista] = await Promise.all([
      supabase.from("perfiles").select("asigna_tareas").eq("id", id).maybeSingle(),
      supabase.from("tarea_asignables").select("persona_id").eq("asignador_id", id),
    ]);
    if (permiso.error || lista.error) {
      console.error("guardarUsuario (asignables):", permiso.error?.code ?? lista.error?.code ?? "sin_codigo");
      return { error: "No se pudo consultar a quiénes puede asignar tareas. Probá de nuevo." };
    }
    const guardado = {
      puede: permiso.data?.asigna_tareas === true,
      personas: (lista.data ?? []).map((a: { persona_id: string }) => a.persona_id),
    };
    if (hayCambioAsignables(guardado, asignables)) asignablesAGuardar = asignables;
  }

  let respExternosAGuardar: { puede: boolean; externos: number[] } | null = null;
  if ("puede" in respExternos) {
    const [permExt, listaExt] = await Promise.all([
      supabase.from("perfiles").select("consultas_externos").eq("id", id).maybeSingle(),
      supabase.from("externo_responsables").select("externo_id").eq("perfil_id", id),
    ]);
    if (permExt.error || listaExt.error) {
      console.error("guardarUsuario (externo_responsables):", permExt.error?.code ?? listaExt.error?.code ?? "sin_codigo");
      return { error: "No se pudo consultar a qué externos puede atender. Probá de nuevo." };
    }
    const guardadoExt = {
      puede: permExt.data?.consultas_externos === true,
      externos: (listaExt.data ?? []).map((r: { externo_id: number }) => Number(r.externo_id)),
    };
    if (hayCambioResponsablesExternos(guardadoExt, respExternos)) respExternosAGuardar = respExternos;
  }

  if (cambiaUsuario) {
    const resUsuario = await llamarFuncion({ accion: "usuario", id, usuario: usuarioNuevo });
    if (!resUsuario.ok) return { error: resUsuario.error };
  }

  const pasos = [
    await supabase.from("perfiles").update(cambiosPerfil).eq("id", id),
    // Aparte, para que un problema con esta columna no frene el resto. Cada
    // cambio queda anotado en la base (permiso_eventos: quién y cuándo).
    ...(cargaRecibos === null || esMiFicha
      ? []
      : [await supabase.from("perfiles").update({ carga_recibos: cargaRecibos }).eq("id", id)]),
    ...(habilitaVencidas === null || esMiFicha
      ? []
      : [await supabase.from("perfiles").update({ habilita_vencidas: habilitaVencidas }).eq("id", id)]),
    ...(gestionaCoberturas === null || esMiFicha
      ? []
      : [await supabase.from("perfiles").update({ gestiona_coberturas: gestionaCoberturas }).eq("id", id)]),
    ...(editaPrestadores === null || esMiFicha
      ? []
      : [await supabase.from("perfiles").update({ edita_prestadores: editaPrestadores }).eq("id", id)]),
    ...(autorizaFormularios === null || esMiFicha
      ? []
      : [await supabase.from("perfiles").update({ autoriza_formularios: autorizaFormularios }).eq("id", id)]),
    ...(recibeComunicados === null || esMiFicha
      ? []
      : [await supabase.from("perfiles").update({ recibe_comunicados: recibeComunicados }).eq("id", id)]),
    await supabase.from("perfil_areas").delete().eq("perfil_id", id),
    await supabase.from("perfil_areas").insert(areas.map((area_id) => ({ perfil_id: id, area_id }))),
    await supabase.from("perfil_herramientas").delete().eq("perfil_id", id),
    await supabase
      .from("perfil_herramientas")
      .insert(herramientas.map((herramienta_id) => ({ perfil_id: id, herramienta_id }))),
  ];
  const fallo = pasos.find((p) => p.error);
  if (fallo) {
    console.error("guardarUsuario:", fallo.error?.message);
    return { error: "No se pudieron guardar todos los cambios. Revisá la ficha y guardá de nuevo." };
  }

  // Si falla un horario, los asignables se guardan igual: el aviso final nombra lo que falló.
  let errorHorario: string | null = null;
  if (quitarHorario && vigenteActual) {
    const { error: errAnular } = await supabase.rpc("horario_asignacion_anular", {
      p_perfil_id: id,
      p_valid_from: vigenteActual.validFrom,
    });
    if (errAnular) {
      console.error("guardarUsuario (horario_asignacion_anular):", errAnular.code ?? "sin_codigo");
      errorHorario = "no se pudo quitar el horario";
    } else {
      await recalcularDiarioDesdeSeguro([id], vigenteActual.validFrom);
    }
  } else if (asignarHorarioNuevo && horarioId !== null) {
    const { error: errAsignar } = await supabase.rpc("horario_asignar", {
      p_perfiles: [id],
      p_area_id: null,
      p_horario_id: horarioId,
      p_desde: horarioDesde,
    });
    if (errAsignar) {
      console.error("guardarUsuario (horario_asignar):", errAsignar.code ?? "sin_codigo");
      errorHorario = "no se pudo asignar el horario";
    } else {
      await recalcularDiarioDesdeSeguro([id], horarioDesde);
    }
  }

  const errorAsignables = asignablesAGuardar ? await guardarAsignables(id, asignablesAGuardar, "guardarUsuario") : null;
  const errorRespExternos = respExternosAGuardar
    ? await guardarResponsablesExternos(id, respExternosAGuardar, "guardarUsuario")
    : null;

  revalidatePath("/admin/usuarios");
  revalidatePath(`/admin/usuarios/${id}`);
  revalidatePath("/admin/novedades");
  revalidatePath("/novedades");
  revalidatePath("/consultas-externas");
  revalidatePath("/externo");
  if (esMiFicha && cambiaUsuario) revalidatePath("/", "layout");
  if (errorHorario && errorAsignables) {
    return {
      error: `Se guardaron los demás datos, pero ${errorHorario} y tampoco a quiénes puede asignar tareas. ${errorAsignables}`,
    };
  }
  if (errorHorario) return { error: `Se guardaron los datos del usuario, pero ${errorHorario}. Probá de nuevo.` };
  if (errorAsignables) return { error: `Se guardaron los demás datos. ${errorAsignables}` };
  if (errorRespExternos) return { error: `Se guardaron los demás datos. ${errorRespExternos}` };
  redirect("/admin/usuarios?ok=guardado");
}

export async function resetearClave(_prev: EstadoAdmin, formData: FormData): Promise<EstadoAdmin> {
  await exigirAdmin();
  const clave = String(formData.get("clave") ?? "");
  if (clave.length < 10) return { error: "La contraseña provisoria debe tener al menos 10 caracteres." };
  const resultado = await llamarFuncion({ accion: "clave", id: String(formData.get("id") ?? ""), clave });
  return resultado.ok ? { ok: true } : { error: resultado.error };
}
