import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { FILTROS_ADMIN, getConsulta, getConsultasAdmin, type FiltroAdmin } from "@/lib/consultas";
import { TEXTOS } from "@/lib/consultas/textos";
import { DosPaneles } from "@/components/chat/dos-paneles";
import { Chat } from "@/components/consultas/chat";
import { ElegiConsulta } from "@/components/consultas/elegi-consulta";
import { FichaAutor } from "@/components/consultas/ficha-autor";
import { ListaConsultasAdmin } from "@/components/consultas/lista-consultas-admin";
import { MarcarLeida } from "@/components/consultas/marcar-leida";

export const metadata: Metadata = { title: "Consulta" };

export default async function ConsultaAdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; filtro?: string }>;
}) {
  const [usuario, { id }, { error, filtro: filtroPedido }] = await Promise.all([exigirAdmin(), params, searchParams]);
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero <= 0) notFound();

  // El filtro de la lista viaja en la dirección, para que la lista de la izquierda no cambie al abrir una.
  const filtro: FiltroAdmin = FILTROS_ADMIN.includes(filtroPedido as FiltroAdmin) ? (filtroPedido as FiltroAdmin) : "esperan";
  const [consulta, consultas] = await Promise.all([getConsulta(numero), getConsultasAdmin(filtro)]);
  if (!consulta) notFound();

  // Si la consulta es del propio admin, "leída" es del lado del autor; si no,
  // del lado de los admins (la base elige el lado según quién llama).
  const esPropia = consulta.perfilId === usuario.id;
  const sinLeer = esPropia ? consulta.respuestaNueva : consulta.sinLeerAdmin;

  return (
    <DosPaneles
      etiquetaLista={TEXTOS.nombre}
      lista={<ListaConsultasAdmin consultas={consultas} filtro={filtro} seleccionadaId={consulta.id} />}
      detalle={
        <>
          <Chat
            consulta={consulta}
            vista="admin"
            yoId={usuario.id}
            esAdmin={usuario.esAdmin}
            ficha={<FichaAutor consulta={consulta} filtro={filtro} error={error === "1"} />}
            volver={{ href: `/admin/reportes?filtro=${filtro}`, texto: TEXTOS.adminVolver }}
          />
          <MarcarLeida reporteId={consulta.id} sinLeer={sinLeer} />
        </>
      }
      vacio={<ElegiConsulta paraAdmin />}
    />
  );
}
