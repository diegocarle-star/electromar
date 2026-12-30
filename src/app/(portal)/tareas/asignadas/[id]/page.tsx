import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { getMensajesTarea, getTarea, puedeAsignarTareas } from "@/lib/tareas";
import { tieneMensajeNuevo } from "@/lib/tareas/mensajes";
import { TEXTOS } from "@/lib/tareas/textos";
import { DetalleTareaVista } from "@/components/tareas/detalle";
import { ChatTarea } from "@/components/tareas/chat";
import { MarcarTareaLeida } from "@/components/tareas/marcar-leida";

export const metadata: Metadata = { title: "Tarea" };

export default async function TareaAsignadaPage({ params }: { params: Promise<{ id: string }> }) {
  const [usuario, { id }] = await Promise.all([exigirUsuarioHabilitado(), params]);
  if (usuario.esAdmin) redirect(`/admin/tareas/${encodeURIComponent(id)}`);
  if (!(await puedeAsignarTareas(usuario))) redirect("/tareas");
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero <= 0) notFound();

  // Solo si la creó esta persona para otra: una ajena (o inexistente) da 404.
  const [detalle, mensajes] = await Promise.all([getTarea(numero, { creadaPor: usuario.id }), getMensajesTarea(numero)]);
  if (!detalle) notFound();
  const { tarea } = detalle;

  return (
    <div className="max-w-3xl">
      <Link href="/tareas/asignadas" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TEXTOS.volverAsignadas}
      </Link>
      <div className="mt-4">
        {/* Quien asigna escribe del lado "admin" del chat; no tiene botones para cambiar la tarea. */}
        <DetalleTareaVista
          detalle={detalle}
          ahora={new Date()}
          conversacion={<ChatTarea tarea={tarea} mensajes={mensajes} lado="admin" yoId={usuario.id} esAdmin={false} />}
        >
          <p className="text-sm text-gris">{TEXTOS.ayudaDetalleAsignada}</p>
        </DetalleTareaVista>
        <MarcarTareaLeida tareaId={tarea.id} sinLeer={tieneMensajeNuevo(tarea, "asignador")} />
      </div>
    </div>
  );
}
