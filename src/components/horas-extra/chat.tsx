import { enviarMensajeHoraExtraAdminAccion } from "@/app/(portal)/admin/horas-extra/acciones";
import { enviarMensajeHoraExtraAccion } from "@/app/(portal)/mi-jornada/horas-extra/acciones";
import { PanelChat } from "@/components/chat/panel-chat";
import { mostrarVisto, type LadoChat } from "@/lib/chat/visto";
import { mensajesHoraExtraParaChat, type MensajeDeHoraExtra } from "@/lib/horas-extra/mensajes";
import { TEXTOS_HORAS_EXTRA } from "@/lib/horas-extra/textos";
import type { HoraExtra } from "@/lib/horas-extra/tipos";

export function ChatHoraExtra({
  horaExtra,
  mensajes,
  lado,
  yoId,
  esAdmin,
}: {
  horaExtra: HoraExtra;
  mensajes: MensajeDeHoraExtra[];
  lado: LadoChat;
  yoId: string;
  esAdmin: boolean;
}) {
  const cerrada = horaExtra.estado === "cancelada" || horaExtra.estado === "anulada";
  const conVisto = mostrarVisto({
    mirando: lado,
    mensajes,
    vistoPorEmpleadoEn: horaExtra.vistoPorUsuarioEn,
    vistoPorAdminEn: horaExtra.vistoPorAdminEn,
  });

  const enviar =
    lado === "admin"
      ? enviarMensajeHoraExtraAdminAccion.bind(null, horaExtra.id)
      : enviarMensajeHoraExtraAccion.bind(null, horaExtra.id);

  return (
    <section id="conversacion" aria-labelledby="titulo-conversacion-he" className="panel scroll-mt-4">
      <h3 id="titulo-conversacion-he" className="subtitulo">
        {TEXTOS_HORAS_EXTRA.conversacion}
      </h3>
      <p className="mt-1 text-sm text-gris">{TEXTOS_HORAS_EXTRA.conversacionAyuda}</p>
      <div className="mt-4 flex h-[30rem] max-h-[80dvh] flex-col overflow-hidden rounded-medio border border-linea-suave bg-superficie">
        <PanelChat
          mensajes={mensajesHoraExtraParaChat(mensajes, lado, yoId)}
          conVisto={conVisto}
          conversacion={{ tipo: "hora_extra", id: horaExtra.id }}
          usuarioId={yoId}
          esAdmin={esAdmin}
          enviar={enviar}
          aviso={TEXTOS_HORAS_EXTRA.privacidad}
          soloLectura={cerrada}
          pie={
            cerrada ? (
              <p role="status" className="aviso mb-2 text-sm">
                {TEXTOS_HORAS_EXTRA.soloLecturaCerrada}
              </p>
            ) : null
          }
        />
      </div>
    </section>
  );
}
