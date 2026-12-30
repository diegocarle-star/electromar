import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { getMensajesTarea, getTarea, puedeHabilitarVencidas } from "@/lib/tareas";
import { ladoDeTarea, tieneMensajeNuevo } from "@/lib/tareas/mensajes";
import { TEXTOS } from "@/lib/tareas/textos";
import { estaAbierta, estaBloqueadaPorPlazo, estaVencida, paraInput } from "@/lib/tareas/tiempo";
import { DetalleTareaVista } from "@/components/tareas/detalle";
import { AccionesAdmin } from "@/components/tareas/acciones-admin";
import { AccionesEmpleado } from "@/components/tareas/acciones-empleado";
import { AvisoPlazo } from "@/components/tareas/aviso-plazo";
import { FormHabilitar } from "@/components/tareas/form-habilitar";
import { ChatTarea } from "@/components/tareas/chat";
import { MarcarTareaLeida } from "@/components/tareas/marcar-leida";

export const metadata: Metadata = { title: "Tarea" };

export default async function TareaAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const [usuario, { id }] = await Promise.all([exigirAdmin(), params]);
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero <= 0) notFound();

  const [detalle, mensajes, habilita] = await Promise.all([
    getTarea(numero),
    getMensajesTarea(numero),
    puedeHabilitarVencidas(usuario),
  ]);
  if (!detalle) notFound();
  const { tarea } = detalle;
  // En su propia tarea, un admin chatea como asignado; en la de otro, como admin.
  const lado = ladoDeTarea(tarea, usuario) ?? "admin";
  const ahora = new Date();
  const vencida = estaVencida(tarea, ahora);
  const esMia = tarea.asignadoId === usuario.id;

  return (
    <div className="max-w-3xl">
      <Link href="/admin/tareas" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TEXTOS.volverAdmin}
      </Link>
      <div className="mt-4">
        <DetalleTareaVista
          detalle={detalle}
          ahora={ahora}
          conversacion={<ChatTarea tarea={tarea} mensajes={mensajes} lado={lado} yoId={usuario.id} esAdmin={usuario.esAdmin} />}
        >
          {estaAbierta(tarea) && (
            <div className="space-y-5">
              {/* Si la tarea es del mismo admin, también tiene sus botones de empleado
                  (o el aviso de que venció y se la tiene que habilitar otro). */}
              {esMia && <AvisoPlazo tarea={tarea} ahora={ahora} />}
              {esMia && !estaBloqueadaPorPlazo(tarea, ahora) && (tarea.estado === "pendiente" || tarea.estado === "bloqueada") && (
                <AccionesEmpleado tareaId={tarea.id} estado={tarea.estado} />
              )}
              {/* Vencida: no se cambia el plazo, se habilita (solo con el permiso, nunca la propia). */}
              {vencida && !esMia && habilita && <FormHabilitar tareaId={tarea.id} minimo={paraInput(ahora)} abierto />}
              {vencida && !esMia && !habilita && <p className="aviso text-sm">{TEXTOS.soloQuienHabilita}</p>}
              {vencida && esMia && <p className="aviso text-sm">{TEXTOS.noHabilitasLaTuya}</p>}
              <AccionesAdmin
                tareaId={tarea.id}
                plazoActual={paraInput(new Date(tarea.venceEn))}
                minimo={paraInput(ahora)}
                vencida={vencida}
                empresaActual={tarea.empresa}
              />
            </div>
          )}
        </DetalleTareaVista>
        <MarcarTareaLeida tareaId={tarea.id} sinLeer={tieneMensajeNuevo(tarea, lado)} />
      </div>
    </div>
  );
}
