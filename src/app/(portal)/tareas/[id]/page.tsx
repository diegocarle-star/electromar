import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { getMensajesTarea, getTarea } from "@/lib/tareas";
import { tieneMensajeNuevo } from "@/lib/tareas/mensajes";
import { TEXTOS } from "@/lib/tareas/textos";
import { DetalleTareaVista } from "@/components/tareas/detalle";
import { AccionesEmpleado } from "@/components/tareas/acciones-empleado";
import { AvisoPlazo } from "@/components/tareas/aviso-plazo";
import { estaBloqueadaPorPlazo } from "@/lib/tareas/tiempo";
import { ChatTarea } from "@/components/tareas/chat";
import { MarcarTareaLeida } from "@/components/tareas/marcar-leida";

export const metadata: Metadata = { title: "Tarea" };

export default async function MiTareaPage({ params }: { params: Promise<{ id: string }> }) {
  const [usuario, { id }] = await Promise.all([exigirUsuarioHabilitado(), params]);
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero <= 0) notFound();

  // Solo si es propia: una ajena (o una que no existe) da 404, sin
  // distinguir una de otra. Los admins ven las de todos en su panel.
  const [detalle, mensajes] = await Promise.all([getTarea(numero, { soloDe: usuario.id }), getMensajesTarea(numero)]);
  if (!detalle) notFound();
  const ahora = new Date();
  const abierta = detalle.tarea.estado === "pendiente" || detalle.tarea.estado === "bloqueada";

  return (
    <div className="max-w-3xl">
      <Link href="/tareas" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TEXTOS.volverMias}
      </Link>
      <div className="mt-4">
        <DetalleTareaVista
          detalle={detalle}
          ahora={ahora}
          conversacion={
            <ChatTarea tarea={detalle.tarea} mensajes={mensajes} lado="empleado" yoId={usuario.id} esAdmin={usuario.esAdmin} />
          }
        >
          {abierta && (
            <div className="space-y-4">
              {/* Vencida: en vez de los botones, qué hacer (la base igual rechaza el cambio). */}
              <AvisoPlazo tarea={detalle.tarea} ahora={ahora} />
              {!estaBloqueadaPorPlazo(detalle.tarea, ahora) && (
                <AccionesEmpleado tareaId={detalle.tarea.id} estado={detalle.tarea.estado} />
              )}
            </div>
          )}
        </DetalleTareaVista>
        <MarcarTareaLeida tareaId={detalle.tarea.id} sinLeer={tieneMensajeNuevo(detalle.tarea, "empleado")} />
      </div>
    </div>
  );
}
