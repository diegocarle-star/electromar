import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { FormComunicado } from "@/components/novedades/form-comunicado";

export const metadata: Metadata = { title: "Nuevo comunicado" };

export default async function NuevoComunicadoPage() {
  await exigirAdmin();
  return (
    <div className="max-w-3xl">
      <Link href="/admin/novedades" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        Volver a novedades
      </Link>
      <h2 className="mt-4 titulo">Nuevo comunicado</h2>
      <p className="bajada">
        Se guarda como borrador: nadie lo ve hasta que lo publiques. Mientras sea borrador lo podés corregir.
      </p>
      <div className="mt-8">
        <FormComunicado />
      </div>
    </div>
  );
}
