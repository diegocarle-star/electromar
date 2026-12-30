import type { Metadata } from "next";
import Link from "next/link";
import { FormClave } from "@/app/(portal)/cuenta/form-clave";
import { exigirExterno } from "@/lib/auth";

export const metadata: Metadata = { title: "Mi cuenta" };

export default async function ExternoCuentaPage({
  searchParams,
}: {
  searchParams: Promise<{ primera?: string }>;
}) {
  const [usuario, { primera }] = await Promise.all([exigirExterno({ permitirProvisoria: true }), searchParams]);

  return (
    <div className="max-w-xl">
      {!usuario.debeCambiarClave && (
        <Link href="/externo" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
          Volver a consultas
        </Link>
      )}
      <h1 className="mt-4 titulo">Mi cuenta</h1>

      {primera && usuario.debeCambiarClave && (
        <p role="status" className="aviso aviso-atencion mt-5">
          Estás usando una contraseña provisoria. Cambiala por una tuya para empezar a responder consultas.
        </p>
      )}

      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 panel">
        <dt className="text-gris">Nombre</dt>
        <dd className="font-semibold">{usuario.nombre}</dd>
        <dt className="text-gris">Usuario</dt>
        <dd className="font-semibold break-all">{usuario.usuario}</dd>
        <dt className="text-gris">Organización</dt>
        <dd className="font-semibold">{usuario.externoNombre ?? "—"}</dd>
        <dt className="text-gris">Tipo de cuenta</dt>
        <dd className="font-semibold">Usuario externo</dd>
      </dl>

      <h2 className="mt-10 text-xl font-semibold text-oscuro">Cambiar contraseña</h2>
      <p className="mt-1 text-gris">
        Si recibiste una contraseña provisoria, cambiala acá. Usá al menos 10 caracteres.
      </p>
      <FormClave volverHref="/externo" />
    </div>
  );
}
