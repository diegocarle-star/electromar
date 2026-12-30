import type { Metadata } from "next";
import Link from "next/link";
import { getUsuarioActual } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TEXTOS as NOVEDADES } from "@/lib/novedades/textos";
import { ControlPushCuenta } from "@/components/push/control-push-cuenta";
import { InterruptorSonido } from "@/components/tareas/interruptor-sonido";
import { TEXTOS } from "@/lib/tareas/textos";
import { FormClave } from "./form-clave";
import { FormCumple } from "./form-cumple";

export const metadata: Metadata = { title: "Mi cuenta" };

export default async function CuentaPage({
  searchParams,
}: {
  searchParams: Promise<{ primera?: string }>;
}) {
  const [usuario, { primera }] = await Promise.all([getUsuarioActual(), searchParams]);
  // Mi cumpleaños: con la contraseña provisoria, primero hay que cambiarla.
  const conCumple = usuario.activo && !usuario.debeCambiarClave;
  const miCumple = conCumple ? await leerMiCumple(usuario.id) : null;

  return (
    <div className="max-w-xl">
      <Link href="/" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        Volver al inicio
      </Link>
      <h2 className="mt-4 titulo">Mi cuenta</h2>

      {primera && usuario.debeCambiarClave && (
        <p role="status" className="aviso aviso-atencion mt-5">
          Estás usando una contraseña provisoria. Cambiala por una tuya para empezar a usar el portal.
        </p>
      )}

      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 panel">
        <dt className="text-gris">Nombre</dt>
        <dd className="font-semibold">{usuario.nombre}</dd>
        <dt className="text-gris">Usuario</dt>
        <dd className="font-semibold break-all">{usuario.usuario}</dd>
        <dt className="text-gris">Rol</dt>
        <dd className="font-semibold">{usuario.esAdmin ? "Administrador" : "Usuario"}</dd>
      </dl>

      <h3 className="mt-10 text-xl font-semibold text-oscuro">Cambiar contraseña</h3>
      <p className="mt-1 text-gris">
        Si Sistemas te dio una contraseña provisoria, cambiala acá. Usá al menos 10 caracteres.
      </p>
      <FormClave />

      {conCumple && (
        <>
          <h3 className="mt-10 text-xl font-semibold text-oscuro">{NOVEDADES.miCumpleTitulo}</h3>
          <p className="mt-1 text-gris">{NOVEDADES.miCumpleAyuda}</p>
          <FormCumple actual={miCumple} />
        </>
      )}

      <h3 className="mt-10 text-xl font-semibold text-oscuro">{TEXTOS.avisosCuentaTitulo}</h3>
      <InterruptorSonido />
      {usuario.activo && !usuario.debeCambiarClave && <ControlPushCuenta />}
    </div>
  );
}

// La fila propia de cumpleaños (política "el propio": nadie lee la de otro).
// Si falla, se muestra como sin cargar.
async function leerMiCumple(perfilId: string): Promise<{ dia: number; mes: number } | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("cumpleanos").select("dia, mes").eq("perfil_id", perfilId).maybeSingle();
  if (error || !data) return null;
  return { dia: Number(data.dia), mes: Number(data.mes) };
}
