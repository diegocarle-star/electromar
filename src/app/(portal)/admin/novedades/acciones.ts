"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/auth";
import { esFechaISO, hoyAR, sumarDias } from "@/lib/novedades/fechas";
import { codigoDeError, validarComunicado, validarCumple, validarEfemeride } from "@/lib/novedades/validar";
import { ERROR_GENERICO, ERRORES_NOVEDADES } from "@/lib/novedades/textos";

// Acciones de administración de Novedades. Cada una vuelve a comprobar que
// quien llama es admin (exigirAdmin) y, además, la base lo vuelve a
// controlar (RLS y el trigger de comunicados). Nunca se loguean textos ni
// nombres: solo ids y códigos de error.

export type Resultado = { ok?: boolean; error?: string };

const CODIGOS = Object.keys(ERRORES_NOVEDADES);

function traducir(funcion: string, error: { message: string; code?: string }): string {
  const codigo = codigoDeError(error.message, CODIGOS);
  if (!codigo) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return codigo ? ERRORES_NOVEDADES[codigo] : ERROR_GENERICO;
}

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const idDe = (formData: FormData) => Number(formData.get("id"));
const esUuid = (s: unknown): s is string =>
  typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

type DatosFormComunicado = {
  titulo: string;
  cuerpo: string;
  enlace: string;
  pideConfirmacion: boolean;
  importante: boolean;
  destacarHasta: string;
};

// ---------------------------------------------------------------------
// Comunicados
// ---------------------------------------------------------------------

export async function crearComunicado(datos: DatosFormComunicado): Promise<Resultado> {
  await exigirAdmin();
  const v = validarComunicado(datos ?? {});
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { data, error } = await supabase.from("comunicados").insert(v.datos).select("id").single();
  if (error) return { error: traducir("crearComunicado", error) };

  redirect(`/admin/novedades/comunicados/${data.id}?ok=creado`);
}

// Solo borradores: si ya se publicó, la base lo rechaza (y acá tampoco se busca).
export async function guardarComunicado(id: number, datos: DatosFormComunicado): Promise<Resultado> {
  await exigirAdmin();
  if (!esId(id)) return { error: ERROR_GENERICO };
  const v = validarComunicado(datos ?? {});
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comunicados")
    .update(v.datos)
    .eq("id", id)
    .eq("estado", "borrador")
    .select("id");
  if (error) return { error: traducir("guardarComunicado", error) };
  if (!data?.length) return { error: ERRORES_NOVEDADES.comunicado_publicado_no_se_edita };

  redirect(`/admin/novedades/comunicados/${id}?ok=guardado`);
}

// Formularios sin campos que escriba la persona (solo el id oculto): van con
// <form action>, no hay nada que se pueda perder al resetear.
async function cambiarEstado(formData: FormData, de: string, a: string, ok: string) {
  await exigirAdmin();
  const id = idDe(formData);
  if (!esId(id)) redirect("/admin/novedades");
  const volver = `/admin/novedades/comunicados/${id}`;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comunicados")
    .update({ estado: a })
    .eq("id", id)
    .eq("estado", de)
    .select("id");
  if (error) {
    const codigo = codigoDeError(error.message, CODIGOS);
    if (!codigo) console.error(`cambiarEstado(${a}):`, id, error.code ?? "sin código");
    redirect(`${volver}?error=${codigo ?? "generico"}`);
  }
  if (!data?.length) redirect(`${volver}?error=transicion_invalida`);
  redirect(`${volver}?ok=${ok}`);
}

export async function publicarComunicado(formData: FormData) {
  await cambiarEstado(formData, "borrador", "publicado", "publicado");
}

export async function archivarComunicado(formData: FormData) {
  await cambiarEstado(formData, "publicado", "archivado", "archivado");
}

export async function borrarComunicado(formData: FormData) {
  await exigirAdmin();
  const id = idDe(formData);
  if (!esId(id)) redirect("/admin/novedades");

  // RLS: solo un admin, y solo borradores.
  const supabase = await createClient();
  const { data, error } = await supabase.from("comunicados").delete().eq("id", id).eq("estado", "borrador").select("id");
  if (error || !data?.length) {
    if (error) console.error("borrarComunicado:", id, error.code ?? "sin código");
    redirect(`/admin/novedades/comunicados/${id}?error=generico`);
  }
  redirect("/admin/novedades?ok=borrado");
}

// "Destacar hasta" de un publicado: se puede cambiar (por ejemplo, para
// sacarlo antes del recuadro "Hoy"). Vacío = sacarlo hoy mismo.
export async function cambiarDestacado(id: number, fecha: string): Promise<Resultado> {
  await exigirAdmin();
  if (!esId(id) || typeof fecha !== "string") return { error: ERROR_GENERICO };
  const valor = fecha === "" ? sumarDias(hoyAR(), -1) : fecha;
  if (!esFechaISO(valor)) return { error: "La fecha no es válida." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comunicados")
    .update({ destacar_hasta: valor })
    .eq("id", id)
    .eq("estado", "publicado")
    .select("id");
  if (error) return { error: traducir("cambiarDestacado", error) };
  if (!data?.length) return { error: ERROR_GENERICO };
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// Efemérides
// ---------------------------------------------------------------------

type DatosFormEfemeride = {
  dia: number;
  mes: number;
  titulo: string;
  descripcion: string;
  enlace: string;
  activa: boolean;
};

export async function guardarEfemeride(id: number | null, datos: DatosFormEfemeride): Promise<Resultado> {
  await exigirAdmin();
  if (id !== null && !esId(id)) return { error: ERROR_GENERICO };
  const v = validarEfemeride(datos ?? {});
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  if (id === null) {
    const { error } = await supabase.from("efemerides").insert(v.datos);
    if (error) return { error: traducir("guardarEfemeride", error) };
  } else {
    const { data, error } = await supabase.from("efemerides").update(v.datos).eq("id", id).select("id");
    if (error) return { error: traducir("guardarEfemeride", error) };
    if (!data?.length) return { error: "No se encontró esa efeméride. Recargá la página." };
  }
  redirect(`/admin/novedades?ver=efemerides&ok=${id === null ? "efemeride-creada" : "efemeride-guardada"}`);
}

export async function cambiarEfemerideActiva(formData: FormData) {
  await exigirAdmin();
  const id = idDe(formData);
  const activa = formData.get("activa") === "1";
  if (!esId(id)) redirect("/admin/novedades?ver=efemerides");

  const supabase = await createClient();
  const { error } = await supabase.from("efemerides").update({ activa }).eq("id", id);
  if (error) {
    console.error("cambiarEfemerideActiva:", id, error.code ?? "sin código");
    redirect("/admin/novedades?ver=efemerides&error=generico");
  }
  redirect("/admin/novedades?ver=efemerides");
}

export async function borrarEfemeride(formData: FormData) {
  await exigirAdmin();
  const id = idDe(formData);
  if (!esId(id)) redirect("/admin/novedades?ver=efemerides");

  const supabase = await createClient();
  const { error } = await supabase.from("efemerides").delete().eq("id", id);
  if (error) {
    console.error("borrarEfemeride:", id, error.code ?? "sin código");
    redirect("/admin/novedades?ver=efemerides&error=generico");
  }
  redirect("/admin/novedades?ver=efemerides&ok=efemeride-borrada");
}

// ---------------------------------------------------------------------
// Cumpleaños (solo día y mes)
// ---------------------------------------------------------------------

// Guarda o cambia el cumpleaños de una persona. No se usa "upsert": la base
// no le da permiso al navegador para cambiar perfil_id, y un upsert lo
// pediría. Primero se intenta cambiar; si no había, se crea.
export async function guardarCumple(perfilId: string, dia: number, mes: number): Promise<Resultado> {
  await exigirAdmin();
  if (!esUuid(perfilId)) return { error: ERROR_GENERICO };
  const v = validarCumple(dia, mes);
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { data, error } = await supabase.from("cumpleanos").update(v.datos).eq("perfil_id", perfilId).select("perfil_id");
  if (error) return { error: traducir("guardarCumple", error) };
  if (!data?.length) {
    const { error: errorAlta } = await supabase.from("cumpleanos").insert({ perfil_id: perfilId, ...v.datos });
    if (errorAlta) return { error: traducir("guardarCumple", errorAlta) };
  }
  refresh();
  return { ok: true };
}

export async function quitarCumple(perfilId: string): Promise<Resultado> {
  await exigirAdmin();
  if (!esUuid(perfilId)) return { error: ERROR_GENERICO };

  const supabase = await createClient();
  const { error } = await supabase.from("cumpleanos").delete().eq("perfil_id", perfilId);
  if (error) return { error: traducir("quitarCumple", error) };
  refresh();
  return { ok: true };
}
