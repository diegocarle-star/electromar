import { enviarMensajeTarea } from "@/app/(portal)/tareas/acciones";
import type { DetalleTarea } from "@/lib/tareas";
import { mensajesTareaParaChat, vistoDelOtroLado, type MensajeDeTarea } from "@/lib/tareas/mensajes";
import { TEXTOS } from "@/lib/tareas/textos";
import { mostrarVisto, type LadoChat } from "@/lib/chat/visto";
import { PanelChat } from "@/components/chat/panel-chat";

// La conversación de una tarea: el mismo chat que Consultas (PanelChat), con
// su propio aviso de privacidad. En una tarea anulada queda de solo lectura;
// en una completada se puede seguir escribiendo. Lo usan el asignado y los
// admins: `lado` dice de qué lado va cada burbuja y `esAdmin` es el rol real
// (para el canal de avisos), nunca se deduce del lado.
export function ChatTarea({
  tarea,
  mensajes,
  lado,
  yoId,
  esAdmin,
}: {
  tarea: DetalleTarea["tarea"];
  mensajes: MensajeDeTarea[];
  lado: LadoChat;
  yoId: string;
  esAdmin: boolean;
}) {
  const anulada = tarea.estado === "anulada";
  const conVisto = mostrarVisto({
    mirando: lado,
    mensajes,
    vistoPorEmpleadoEn: tarea.vistoPorAsignadoEn,
    // La persona asignada ve "Visto" si la abrió un admin o quien la asignó;
    // del lado admin (también quien asigna) no cambia.
    vistoPorAdminEn: lado === "empleado" ? vistoDelOtroLado(tarea) : tarea.vistoPorAdminEn,
  });

  return (
    <section id="conversacion" aria-labelledby="titulo-conversacion" className="panel scroll-mt-4">
      <h3 id="titulo-conversacion" className="subtitulo">
        {TEXTOS.conversacion}
      </h3>
      <p className="mt-1 text-sm text-gris">{TEXTOS.conversacionAyuda}</p>
      <div className="mt-4 flex h-[30rem] max-h-[80dvh] flex-col overflow-hidden rounded-medio border border-linea-suave bg-superficie">
        <PanelChat
          mensajes={mensajesTareaParaChat(mensajes, lado, yoId)}
          conVisto={conVisto}
          conversacion={{ tipo: "tarea", id: tarea.id }}
          usuarioId={yoId}
          esAdmin={esAdmin}
          enviar={enviarMensajeTarea.bind(null, tarea.id)}
          aviso={TEXTOS.privacidad}
          soloLectura={anulada}
          pie={
            anulada ? (
              <p role="status" className="aviso mb-2 text-sm">
                {TEXTOS.anuladaSoloLectura}
              </p>
            ) : null
          }
        />
      </div>
    </section>
  );
}
