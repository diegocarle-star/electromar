import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DosPaneles } from "@/components/chat/dos-paneles";
import { DetalleConsultaExternaVista } from "@/components/externos/detalle-consulta-externa";
import { ElegiConsultaExterna } from "@/components/externos/elegi-consulta-externa";
import {
  FiltrosConsultasInternas,
  type FiltroEstadoValor,
} from "@/components/externos/filtros-consultas-internas";
import { ListaConsultasExternas } from "@/components/externos/lista-consultas-externas";
import { exigirConsultasExternos } from "@/lib/auth";
import {
  listarConsultasInterno,
  misExternosAsignados,
  obtenerDetalleConsultaInterno,
  todosLosExternos,
} from "@/lib/externos-servidor";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";

export const metadata: Metadata = { title: TEXTOS_EXTERNOS.tituloSeccion };

export default async function DetalleConsultaExternaInternoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ externo?: string; estado?: string; avisoAdjunto?: string }>;
}) {
  const usuario = await exigirConsultasExternos();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const consultaId = Number(id);
  if (!Number.isSafeInteger(consultaId) || consultaId <= 0) notFound();

  const [consultas, detalle, asignados, todasOrg] = await Promise.all([
    listarConsultasInterno(),
    obtenerDetalleConsultaInterno(consultaId),
    misExternosAsignados(usuario.id),
    todosLosExternos(),
  ]);
  if (!detalle) notFound();

  const extNum = Number(sp.externo);
  const externoId = Number.isSafeInteger(extNum) && extNum > 0 ? extNum : null;
  const estado: FiltroEstadoValor =
    sp.estado === "abierta" || sp.estado === "finalizada" ? sp.estado : "todas";
  const fParams = new URLSearchParams();
  if (externoId) fParams.set("externo", String(externoId));
  if (estado !== "todas") fParams.set("estado", estado);
  const qs = fParams.toString();
  const queryString = qs ? `?${qs}` : "";

  const filtradas = consultas.filter((c) => {
    if (externoId !== null && c.externo_id !== externoId) return false;
    if (estado !== "todas" && c.estado !== estado) return false;
    return true;
  });
  const puedeAbrir = asignados.length > 0;

  return (
    <DosPaneles
      etiquetaLista={TEXTOS_EXTERNOS.tituloSeccion}
      lista={
        <ListaConsultasExternas
          titulo={TEXTOS_EXTERNOS.tituloSeccion}
          consultas={filtradas}
          seleccionadaId={consultaId}
          vista="interno"
          basePath="/consultas-externas"
          puedeAbrir={puedeAbrir}
          queryString={queryString}
          filtros={
            <FiltrosConsultasInternas
              organizaciones={todasOrg.map(({ id: orgId, nombre }) => ({ id: orgId, nombre }))}
              externoActual={externoId ? String(externoId) : ""}
              estadoActual={estado}
              rutaBase={`/consultas-externas/${consultaId}`}
            />
          }
        />
      }
      detalle={
        <DetalleConsultaExternaVista
          detalle={detalle}
          vista="interno"
          yoId={usuario.id}
          esAdmin={usuario.esAdmin}
          basePath={`/consultas-externas${queryString}`}
          avisoAdjunto={sp.avisoAdjunto === "1"}
        />
      }
      vacio={<ElegiConsultaExterna hrefNueva="/consultas-externas/nueva" puedeAbrir={puedeAbrir} />}
    />
  );
}
