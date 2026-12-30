import Link from "next/link";
import type { ReactNode } from "react";
import { enviarMensajeConsulta } from "@/app/(portal)/consultas/acciones";
import type { Consulta } from "@/lib/consultas";
import { mensajesParaChat, numeroConsulta, type Vista } from "@/lib/consultas/formato";
import { TEXTOS } from "@/lib/consultas/textos";
import { mostrarVisto } from "@/lib/chat/visto";
import { EtiquetaEstado } from "@/components/consultas/etiqueta-estado";
import { PanelChat } from "@/components/chat/panel-chat";

// El chat de una consulta (el panel derecho). Lo usan el empleado y los
// admins: cambia de qué lado va cada burbuja (vista) y lo que se agrega arriba
// (la ficha del autor, que trae los botones de estado). El encabezado queda
// fijo; los mensajes tienen su propio scroll y la caja queda abajo.
export function Chat({
  consulta,
  vista,
  yoId,
  esAdmin,
  ficha,
  volver,
}: {
  consulta: Consulta;
  vista: Vista;
  yoId: string;
  esAdmin: boolean; // el rol real de quien mira (no la vista: un admin puede ver su propia consulta como empleado)
  ficha?: ReactNode;
  volver: { href: string; texto: string }; // solo se ve en el celular (en el escritorio la lista está al lado)
}) {
  const conVisto = mostrarVisto({
    mirando: vista,
    mensajes: consulta.mensajes,
    vistoPorEmpleadoEn: consulta.vistoPorAutorEn,
    vistoPorAdminEn: consulta.vistoPorAdminEn,
  });

  return (
    <section aria-labelledby="titulo-consulta" className="flex min-h-0 flex-1 flex-col">
      <header className="shrink-0 border-b border-linea-suave px-4 py-3 sm:px-5">
        <div className="mensajeria-volver">
          <Link href={volver.href} className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
            {volver.texto}
          </Link>
        </div>
        <h3 id="titulo-consulta" className="titulo">
          Consulta {numeroConsulta(consulta.id)}
        </h3>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-gris">
          <EtiquetaEstado estado={consulta.estado} />
          <span>{consulta.herramienta ?? TEXTOS.sinHerramienta}</span>
        </p>
      </header>

      {ficha && <div className="max-h-[50%] shrink-0 overflow-y-auto border-b border-linea-suave bg-superficie-2 px-4 py-2 sm:px-5">{ficha}</div>}

      <PanelChat
        mensajes={mensajesParaChat(consulta.mensajes, vista, yoId)}
        conVisto={conVisto}
        conversacion={{ tipo: "consulta", id: consulta.id }}
        usuarioId={yoId}
        esAdmin={esAdmin}
        enviar={enviarMensajeConsulta.bind(null, consulta.id)}
        aviso={TEXTOS.aviso}
        pie={
          consulta.estado === "resuelto" ? (
            <p role="status" className="aviso aviso-ok mb-2 text-sm">
              {TEXTOS.resuelta}
            </p>
          ) : null
        }
      />
    </section>
  );
}
