import type { Metadata } from "next";
import { DosPaneles } from "@/components/chat/dos-paneles";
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
  todosLosExternos,
} from "@/lib/externos-servidor";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";

export const metadata: Metadata = { title: TEXTOS_EXTERNOS.tituloSeccion };

function parsearFiltros(sp: { externo?: string; estado?: string }) {
  const extNum = Number(sp.externo);
  const externoId = Number.isSafeInteger(extNum) && extNum > 0 ? extNum : null;
  const estado: FiltroEstadoValor =
    sp.estado === "abierta" || sp.estado === "finalizada" ? sp.estado : "todas";
  const params = new URLSearchParams();
  if (externoId) params.set("externo", String(externoId));
  if (estado !== "todas") params.set("estado", estado);
  const qs = params.toString();
  return { externoId, externoActual: externoId ? String(externoId) : "", estado, queryString: qs ? `?${qs}` : "" };
}

export default async function ConsultasExternasPage({
  searchParams,
}: {
  searchParams: Promise<{ externo?: string; estado?: string }>;
}) {
  const usuario = await exigirConsultasExternos();
  const [sp, consultas, asignados, todasOrg] = await Promise.all([
    searchParams,
    listarConsultasInterno(),
    misExternosAsignados(usuario.id),
    todosLosExternos(),
  ]);

  const { externoId, externoActual, estado, queryString } = parsearFiltros(sp);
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
          seleccionadaId={null}
          vista="interno"
          basePath="/consultas-externas"
          puedeAbrir={puedeAbrir}
          queryString={queryString}
          filtros={
            <FiltrosConsultasInternas
              organizaciones={todasOrg.map(({ id, nombre }) => ({ id, nombre }))}
              externoActual={externoActual}
              estadoActual={estado}
              rutaBase="/consultas-externas"
            />
          }
        />
      }
      detalle={null}
      vacio={<ElegiConsultaExterna hrefNueva="/consultas-externas/nueva" puedeAbrir={puedeAbrir} />}
    />
  );
}
