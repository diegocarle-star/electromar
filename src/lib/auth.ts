import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Usuario = {
  id: string;
  email: string; // mail interno (usuario@portal.interno)
  usuario: string;
  nombre: string;
  esAdmin: boolean;
  activo: boolean;
  debeCambiarClave: boolean;
  veDatosSalud: boolean; // datos de afiliados (los admins siempre)
  esExterno: boolean;
  externoId: number | null;
  externoNombre: string | null;
  externoActivo: boolean;
};

// Devuelve el usuario logueado con su perfil. Si no hay sesión válida,
// manda al login. `cache` hace que se consulte una sola vez por pedido
// aunque la llamen el layout y la página.
export const getUsuarioActual = cache(async (): Promise<Usuario> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/login");

  const { data: perfil } = await supabase
    .from("perfiles")
    .select("usuario, nombre, rol, activo, debe_cambiar_clave, ve_datos_salud")
    .eq("id", claims.sub)
    .maybeSingle();

  let esExterno = false;
  let externoId: number | null = null;
  let externoNombre: string | null = null;
  let externoActivo = false;

  const { data: extPerfil, error: errExt } = await supabase
    .from("perfiles")
    .select("tipo, externo_id")
    .eq("id", claims.sub)
    .maybeSingle();
  if (!errExt && extPerfil?.tipo === "externo") {
    esExterno = true;
    const rawId = Number(extPerfil.externo_id);
    if (Number.isInteger(rawId) && rawId > 0) {
      externoId = rawId;
      const { data: org } = await supabase
        .from("externos")
        .select("nombre, activo")
        .eq("id", rawId)
        .maybeSingle();
      if (org) {
        externoNombre = typeof org.nombre === "string" ? org.nombre : null;
        externoActivo = Boolean(org.activo);
      }
    }
  }

  const email = typeof claims.email === "string" ? claims.email : "";
  const usuario = perfil?.usuario || email.split("@")[0] || "";
  const activo = Boolean(perfil?.activo);

  return {
    id: claims.sub,
    email,
    usuario,
    nombre: perfil?.nombre || usuario,
    // Un usuario externo jamás cuenta como admin ni ve datos de salud internos.
    esAdmin: !esExterno && perfil?.rol === "admin" && activo,
    activo,
    debeCambiarClave: Boolean(perfil?.debe_cambiar_clave),
    veDatosSalud: !esExterno && activo && (perfil?.rol === "admin" || Boolean(perfil?.ve_datos_salud)),
    esExterno,
    externoId,
    externoNombre,
    externoActivo,
  };
});

// Para páginas y acciones del portal interno (todas menos "Mi cuenta" y el cambio de
// clave): un externo siempre es redirigido a /externo; con contraseña provisoria
// manda a "Mi cuenta".
export async function exigirUsuarioHabilitado(): Promise<Usuario> {
  const usuario = await getUsuarioActual();
  if (usuario.esExterno) redirect("/externo");
  if (usuario.activo && usuario.debeCambiarClave) redirect("/cuenta?primera=1");
  return usuario;
}

// Para páginas y acciones exclusivas del usuario externo (/externo).
// Con `permitirProvisoria: true` lo usan el layout externo y `/externo/cuenta`,
// igual que `/cuenta` usa `getUsuarioActual()` en el portal interno.
export async function exigirExterno({ permitirProvisoria = false }: { permitirProvisoria?: boolean } = {}): Promise<Usuario> {
  const usuario = await getUsuarioActual();
  if (!usuario.esExterno) redirect("/");
  if (!permitirProvisoria && usuario.activo && usuario.externoActivo && usuario.debeCambiarClave) {
    redirect("/externo/cuenta?primera=1");
  }
  return usuario;
}

// Para páginas y acciones de administración.
export async function exigirAdmin(): Promise<Usuario> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.esAdmin) redirect("/");
  return usuario;
}

// ¿Quién usa "Consultas a externos" desde Pensando Salud? Responsables con permiso o admins (supervisión).
export const puedeConsultasExternos = cache(async (usuario: Usuario): Promise<boolean> => {
  if (usuario.esExterno || !usuario.activo || usuario.debeCambiarClave) return false;
  if (usuario.esAdmin) return true;
  const supabase = await createClient();
  const { data, error } = await supabase.from("perfiles").select("consultas_externos").eq("id", usuario.id).maybeSingle();
  if (error) return false;
  return Boolean(data?.consultas_externos);
});

export async function exigirConsultasExternos(): Promise<Usuario> {
  const usuario = await exigirUsuarioHabilitado();
  if (!(await puedeConsultasExternos(usuario))) redirect("/");
  return usuario;
}

// ¿Quien está usando el portal gestiona coberturas especiales? Ser admin NO
// alcanza: es el permiso perfiles.gestiona_coberturas. Consulta aparte (y no
// dentro de getUsuarioActual): si la base todavía no tiene la migración, esto
// falla solo y devuelve false, sin romper el login. Con `cache`, el layout, la
// página y el inicio consultan una sola vez por pedido.
export const puedeGestionarCoberturas = cache(async (usuario: Usuario): Promise<boolean> => {
  if (!usuario.activo || usuario.debeCambiarClave) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.from("perfiles").select("gestiona_coberturas").eq("id", usuario.id).maybeSingle();
  if (error) return false;
  return Boolean(data?.gestiona_coberturas);
});

// Para páginas y acciones de Coberturas especiales. Sin el permiso (aunque sea
// admin), al inicio. La base lo vuelve a controlar (RLS y las RPC cob_*).
export async function exigirCoberturas(): Promise<Usuario> {
  const usuario = await exigirUsuarioHabilitado();
  if (!(await puedeGestionarCoberturas(usuario))) redirect("/");
  return usuario;
}

// ¿Quien está usando el portal puede editar prestadores (alta, edición,
// observaciones, baja y carga de Excel)? Separado de ver la lista; ser admin
// no alcanza. Consulta aparte para no romper el login si falta la migración.
export const puedeEditarPrestadores = cache(async (usuario: Usuario): Promise<boolean> => {
  if (!usuario.activo || usuario.debeCambiarClave) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.from("perfiles").select("edita_prestadores").eq("id", usuario.id).maybeSingle();
  if (error) return false;
  return Boolean(data?.edita_prestadores);
});

// Para Server Actions de escritura de Prestadores.
export async function exigirEditarPrestadores(): Promise<Usuario> {
  const usuario = await exigirUsuarioHabilitado();
  if (!(await puedeEditarPrestadores(usuario))) redirect("/herramientas/prestadores");
  return usuario;
}

// ¿Quien está usando el portal autoriza los formularios de coberturas (el
// médico)? Es un permiso aparte (perfiles.autoriza_formularios): ser admin no
// alcanza y tampoco da acceso al padrón. Consulta aparte para no romper el
// login si falta la migración.
export const puedeAutorizarFormularios = cache(async (usuario: Usuario): Promise<boolean> => {
  if (!usuario.activo || usuario.debeCambiarClave) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.from("perfiles").select("autoriza_formularios").eq("id", usuario.id).maybeSingle();
  if (error) return false;
  return Boolean(data?.autoriza_formularios);
});

// Para páginas y acciones del médico. Sin el permiso (aunque sea admin), al
// inicio. La base lo vuelve a controlar (las RPC cob_formulario*).
export async function exigirMedicoCoberturas(): Promise<Usuario> {
  const usuario = await exigirUsuarioHabilitado();
  if (!(await puedeAutorizarFormularios(usuario))) redirect("/");
  return usuario;
}
