import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { getTareasAsignadas, puedeAsignarTareas, type TareaConPersona } from "@/lib/tareas";
import { TEXTOS } from "@/lib/tareas/textos";
import { TablaTareas } from "@/components/tareas/admin";

export const metadata: Metadata = { title: TEXTOS.tareasAsignadas };

export default async function TareasAsignadasPage({ searchParams }: { searchParams: Promise<{ ok?: string; n?: string }> }) {
  const usuario = await exigirUsuarioHabilitado();
  // Un admin usa su panel; sin el permiso, esta pantalla no existe para la persona.
  if (usuario.esAdmin) redirect("/admin/tareas");
  if (!(await puedeAsignarTareas(usuario))) redirect("/tareas");

  const params = await searchParams;
  const creadas = params.ok === "creadas" ? Number(params.n) : 0;
  const ahora = new Date();

  let tareas: TareaConPersona[] = [];
  let fallo = false;
  try {
    tareas = await getTareasAsignadas(usuario.id);
  } catch {
    fallo = true;
  }

  return (
    <div className="pantalla-ancha">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo">{TEXTOS.tareasAsignadas}</h2>
          <p className="bajada">{TEXTOS.bajadaAsignadas}</p>
        </div>
        <Link href="/tareas/asignadas/nueva" className="boton min-h-11">
          {TEXTOS.nuevaTarea}
        </Link>
      </div>

      {Number.isSafeInteger(creadas) && creadas > 0 && (
        <p role="status" className="aviso aviso-ok mt-6">
          {TEXTOS.creadas(creadas)}
        </p>
      )}

      <div className="mt-8">
        {fallo ? (
          <p role="alert" className="aviso aviso-error">
            {TEXTOS.noSePuedeCargarAsignadas}
          </p>
        ) : (
          <TablaTareas
            tareas={tareas}
            ahora={ahora}
            conFiltros={false}
            yoId={usuario.id}
            rutaBase="/tareas/asignadas"
            comoAsignador
            vacioTexto={TEXTOS.vacioAsignadas}
          />
        )}
      </div>
    </div>
  );
}
