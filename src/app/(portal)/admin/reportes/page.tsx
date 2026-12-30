import type { Metadata } from "next";
import { exigirAdmin } from "@/lib/auth";
import { FILTROS_ADMIN, getConsultasAdmin, type FiltroAdmin } from "@/lib/consultas";
import { TEXTOS } from "@/lib/consultas/textos";
import { DosPaneles } from "@/components/chat/dos-paneles";
import { ElegiConsulta } from "@/components/consultas/elegi-consulta";
import { ListaConsultasAdmin } from "@/components/consultas/lista-consultas-admin";

export const metadata: Metadata = { title: TEXTOS.nombre };

// La ruta sigue siendo /admin/reportes (la tabla se llama "reportes");
// en pantalla se llama "Consultas".
export default async function ConsultasAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string }>;
}) {
  await exigirAdmin();
  const params = await searchParams;
  const filtro: FiltroAdmin = FILTROS_ADMIN.includes(params.filtro as FiltroAdmin)
    ? (params.filtro as FiltroAdmin)
    : "esperan";
  const consultas = await getConsultasAdmin(filtro);

  return (
    <DosPaneles
      etiquetaLista={TEXTOS.nombre}
      lista={<ListaConsultasAdmin consultas={consultas} filtro={filtro} seleccionadaId={null} />}
      detalle={null}
      vacio={<ElegiConsulta paraAdmin />}
    />
  );
}
