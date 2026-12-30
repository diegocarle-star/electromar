import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { getHabilitaciones, getTodasLasTareas, type Persona, type TareaConPersona } from "@/lib/tareas";
import { TEXTOS } from "@/lib/tareas/textos";
import { Registro } from "@/components/tareas/admin";

export const metadata: Metadata = { title: TEXTOS.registro };

export default async function RegistroTareasPage() {
  await exigirAdmin();
  const ahora = new Date();

  let tareas: TareaConPersona[] = [];
  let personas: Persona[] = [];
  let habilitaciones = new Map<number, number>();
  let fallo = false;
  try {
    [{ tareas, personas }, habilitaciones] = await Promise.all([getTodasLasTareas(), getHabilitaciones()]);
  } catch {
    fallo = true;
  }

  return (
    <div className="pantalla-ancha">
      <Link href="/admin/tareas" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TEXTOS.volverAdmin}
      </Link>
      <h2 className="titulo mt-4">{TEXTOS.registro}</h2>
      <p className="bajada">{TEXTOS.bajadaRegistro}</p>
      <div className="mt-8">
        {fallo ? (
          <p role="alert" className="aviso aviso-error">
            No se pudo cargar el registro. Probá de nuevo en un rato.
          </p>
        ) : (
          <Registro tareas={tareas} personas={personas} ahora={ahora} habilitaciones={habilitaciones} />
        )}
      </div>
    </div>
  );
}
