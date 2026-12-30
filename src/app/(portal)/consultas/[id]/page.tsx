import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getConsulta, getMisConsultas, usuarioParaConsultas } from "@/lib/consultas";
import { TEXTOS } from "@/lib/consultas/textos";
import { DosPaneles } from "@/components/chat/dos-paneles";
import { Chat } from "@/components/consultas/chat";
import { ElegiConsulta } from "@/components/consultas/elegi-consulta";
import { ListaMisConsultas } from "@/components/consultas/lista-mis-consultas";
import { MarcarLeida } from "@/components/consultas/marcar-leida";

export const metadata: Metadata = { title: "Consulta" };

export default async function ConsultaPage({ params }: { params: Promise<{ id: string }> }) {
  const [usuario, { id }] = await Promise.all([usuarioParaConsultas(), params]);
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero <= 0) notFound();

  // Solo si es propia: una ajena (o una que no existe) da 404, sin
  // distinguir una de otra. Los admins responden desde su panel.
  const [consulta, consultas] = await Promise.all([getConsulta(numero, usuario.id), getMisConsultas(usuario.id)]);
  if (!consulta) notFound();

  return (
    <DosPaneles
      etiquetaLista={TEXTOS.misConsultas}
      lista={<ListaMisConsultas consultas={consultas} seleccionadaId={consulta.id} />}
      detalle={
        <>
          <Chat
            consulta={consulta}
            vista="empleado"
            yoId={usuario.id}
            esAdmin={usuario.esAdmin}
            volver={{ href: "/consultas", texto: TEXTOS.volver }}
          />
          <MarcarLeida reporteId={consulta.id} sinLeer={consulta.respuestaNueva} />
        </>
      }
      vacio={<ElegiConsulta />}
    />
  );
}
