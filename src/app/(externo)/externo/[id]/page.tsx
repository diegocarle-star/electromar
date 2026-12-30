import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { DosPaneles } from "@/components/chat/dos-paneles";
import { DetalleConsultaExternaVista } from "@/components/externos/detalle-consulta-externa";
import { ElegiConsultaExterna } from "@/components/externos/elegi-consulta-externa";
import { ListaConsultasExternas } from "@/components/externos/lista-consultas-externas";
import { exigirExterno } from "@/lib/auth";
import { listarConsultasExterno, obtenerDetalleConsultaExterno } from "@/lib/externos-servidor";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";

export const metadata: Metadata = { title: TEXTOS_EXTERNOS.tituloSeccion };

export default async function ExternoDetallePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ avisoAdjunto?: string }>;
}) {
  const usuario = await exigirExterno();
  if (!usuario.activo || !usuario.externoActivo) return null;
  if (usuario.debeCambiarClave) redirect("/externo/cuenta?primera=1");

  const [{ id }, { avisoAdjunto }] = await Promise.all([params, searchParams]);
  const consultaId = Number(id);
  if (!Number.isSafeInteger(consultaId) || consultaId <= 0) notFound();

  const [consultas, detalle] = await Promise.all([
    listarConsultasExterno(),
    obtenerDetalleConsultaExterno(consultaId),
  ]);
  if (!detalle) notFound();

  const titulo = usuario.externoNombre ? `Consultas · ${usuario.externoNombre}` : "Mis consultas";

  return (
    <DosPaneles
      etiquetaLista={titulo}
      lista={
        <ListaConsultasExternas
          titulo={titulo}
          consultas={consultas}
          seleccionadaId={consultaId}
          vista="externo"
          basePath="/externo"
          puedeAbrir
        />
      }
      detalle={
        <DetalleConsultaExternaVista
          detalle={detalle}
          vista="externo"
          yoId={usuario.id}
          esAdmin={false}
          basePath="/externo"
          avisoAdjunto={avisoAdjunto === "1"}
        />
      }
      vacio={<ElegiConsultaExterna hrefNueva="/externo/nueva" puedeAbrir />}
    />
  );
}
