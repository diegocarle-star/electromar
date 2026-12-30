// Edge Function "admin-usuarios": alta de usuarios, cambio de usuario y reseteo de contraseñas.
//
// Por qué existe: crear usuarios o cambiarles el mail/clave en Supabase Auth exige
// la clave "service_role", que se saltea RLS. Acá esa clave vive SOLO dentro de
// Supabase (variable de entorno de la función): nunca pasa por Vercel, por el
// navegador ni por el código del portal.
//
// Quién puede llamarla: solo alguien con sesión válida, activo y con rol admin.
import { createClient } from "npm:@supabase/supabase-js@2";

const DOMINIO = "portal.interno";
const RE_USUARIO = /^[a-z0-9][a-z0-9._-]{2,29}$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLAVE_MINIMA = 10;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const ids = (v: unknown): number[] =>
  Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "Método no permitido." }, 405);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  // 1) ¿Quién llama? Validamos su token contra Supabase Auth.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: quien } = await admin.auth.getUser(token);
  if (!quien?.user) return json({ ok: false, error: "Sesión inválida." }, 401);

  // 2) ¿Es admin activo?
  const { data: perfil } = await admin
    .from("perfiles")
    .select("rol, activo")
    .eq("id", quien.user.id)
    .maybeSingle();
  if (perfil?.rol !== "admin" || !perfil.activo) {
    return json({ ok: false, error: "Solo un administrador puede hacer esto." }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "Pedido inválido." }, 400);
  }

  // ---------------------------------------------------------------- crear
  if (body.accion === "crear") {
    const usuario = String(body.usuario ?? "").trim().toLowerCase();
    const nombre = String(body.nombre ?? "").trim();
    const clave = String(body.clave ?? "");

    if (!RE_USUARIO.test(usuario)) {
      return json({ ok: false, error: "El usuario debe tener de 3 a 30 caracteres: letras minúsculas, números, punto o guion." });
    }
    if (nombre.length < 2 || nombre.length > 80) {
      return json({ ok: false, error: "Escribí el nombre de la persona (2 a 80 caracteres)." });
    }
    if (clave.length < CLAVE_MINIMA) {
      return json({ ok: false, error: `La contraseña provisoria debe tener al menos ${CLAVE_MINIMA} caracteres.` });
    }

    const { data: creado, error: errorAlta } = await admin.auth.admin.createUser({
      email: `${usuario}@${DOMINIO}`,
      password: clave,
      email_confirm: true,
      user_metadata: { nombre },
    });
    if (errorAlta || !creado?.user) {
      const repetido = /already|registered|exists/i.test(errorAlta?.message ?? "");
      return json({
        ok: false,
        error: repetido ? `Ya existe el usuario "${usuario}".` : "No se pudo crear el usuario.",
      });
    }
    const id = creado.user.id;

    // El trigger ya creó el perfil (inactivo). Lo completamos y activamos.
    const pasos = [
      await admin
        .from("perfiles")
        .update({ nombre, rol: body.esAdmin === true ? "admin" : "usuario", activo: true })
        .eq("id", id),
      await admin.from("perfil_areas").insert(ids(body.areas).map((area_id) => ({ perfil_id: id, area_id }))),
      await admin
        .from("perfil_herramientas")
        .insert(ids(body.herramientas).map((herramienta_id) => ({ perfil_id: id, herramienta_id }))),
    ];
    const fallo = pasos.find((p) => p.error);
    if (fallo) {
      // Si algo falla, no dejamos un usuario a medio crear.
      await admin.auth.admin.deleteUser(id);
      console.error("alta incompleta:", fallo.error?.message);
      return json({ ok: false, error: "No se pudo completar el alta. No se creó el usuario." });
    }
    return json({ ok: true, id });
  }

  // ---------------------------------------------------------------- clave
  if (body.accion === "clave") {
    const id = String(body.id ?? "");
    const clave = String(body.clave ?? "");
    if (clave.length < CLAVE_MINIMA) {
      return json({ ok: false, error: `La contraseña provisoria debe tener al menos ${CLAVE_MINIMA} caracteres.` });
    }
    const { error } = await admin.auth.admin.updateUserById(id, { password: clave });
    if (error) return json({ ok: false, error: "No se pudo cambiar la contraseña." });
    await admin.from("perfiles").update({ debe_cambiar_clave: true }).eq("id", id);
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- usuario
  if (body.accion === "usuario") {
    const id = String(body.id ?? "").trim();
    const usuario = String(body.usuario ?? "").trim().toLowerCase();

    if (!RE_UUID.test(id)) {
      return json({ ok: false, error: "Usuario inválido." });
    }
    if (!RE_USUARIO.test(usuario)) {
      return json({
        ok: false,
        error: "El usuario debe tener de 3 a 30 caracteres: letras minúsculas, números, punto o guion.",
      });
    }

    const { data: actual, error: errorActual } = await admin
      .from("perfiles")
      .select("id, usuario")
      .eq("id", id)
      .maybeSingle();
    if (errorActual || !actual) {
      return json({ ok: false, error: "No se encontró el usuario." });
    }
    if (actual.usuario === usuario) {
      return json({ ok: true, usuario });
    }

    const { data: duplicado, error: errorDuplicado } = await admin
      .from("perfiles")
      .select("id")
      .eq("usuario", usuario)
      .neq("id", id)
      .maybeSingle();
    if (errorDuplicado) {
      console.error("chequeo duplicado usuario:", errorDuplicado.code ?? errorDuplicado.message);
      return json({ ok: false, error: "No se pudo verificar el nombre de usuario." });
    }
    if (duplicado) {
      return json({ ok: false, error: `Ya existe el usuario "${usuario}".` });
    }

    const { data: cuentaAuth, error: errorAuthLeer } = await admin.auth.admin.getUserById(id);
    if (errorAuthLeer || !cuentaAuth?.user) {
      return json({ ok: false, error: "No se encontró la cuenta del usuario." });
    }
    const emailAnterior = cuentaAuth.user.email;

    const { error: errorAuth } = await admin.auth.admin.updateUserById(id, {
      email: `${usuario}@${DOMINIO}`,
      email_confirm: true,
    });
    if (errorAuth) {
      const repetido = /already|registered|exists|duplicate/i.test(errorAuth.message ?? "");
      if (!repetido) console.error("cambio email auth:", errorAuth.message);
      return json({
        ok: false,
        error: repetido ? `Ya existe el usuario "${usuario}".` : "No se pudo cambiar el nombre de usuario.",
      });
    }

    const { error: errorPerfil } = await admin.from("perfiles").update({ usuario }).eq("id", id);
    if (errorPerfil) {
      if (emailAnterior) {
        await admin.auth.admin.updateUserById(id, { email: emailAnterior, email_confirm: true });
      }
      console.error("cambio usuario perfil:", errorPerfil.code ?? errorPerfil.message);
      return json({ ok: false, error: "No se pudo actualizar el nombre de usuario." });
    }

    return json({ ok: true, usuario });
  }

  return json({ ok: false, error: "Acción desconocida." }, 400);
});
