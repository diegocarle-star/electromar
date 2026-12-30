import type { Metadata } from "next";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { getMisTareas, type Tarea } from "@/lib/tareas";
import { TEXTOS } from "@/lib/tareas/textos";
import { ListaMisTareas } from "@/components/tareas/lista-mis-tareas";
import { PanelPersonal } from "@/components/tareas/panel-personal";

export const metadata: Metadata = { title: TEXTOS.misTareas };

export default async function MisTareasPage() {
  const usuario = await exigirUsuarioHabilitado();
  // "Vencida" y "por vencer" se calculan con la hora de este pedido.
  const ahora = new Date();

  let tareas: Tarea[] = [];
  let fallo = false;
  try {
    // Solo las propias (un admin también ve acá solo las suyas).
    tareas = await getMisTareas(usuario.id);
  } catch {
    fallo = true;
  }

  return (
    <div className="max-w-3xl">
      <h2 className="titulo">{TEXTOS.misTareas}</h2>
      <p className="bajada">{TEXTOS.bajadaMias}</p>
      <div className="mt-8">
        {fallo ? (
          <p role="alert" className="aviso aviso-error">
            No se pudieron cargar tus tareas. Probá de nuevo en un rato.
          </p>
        ) : (
          <>
            <PanelPersonal tareas={tareas} ahora={ahora} />
            <ListaMisTareas tareas={tareas} ahora={ahora} />
          </>
        )}
      </div>
    </div>
  );
}
