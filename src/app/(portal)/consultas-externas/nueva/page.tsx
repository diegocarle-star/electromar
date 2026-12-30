import type { Metadata } from "next";
import Link from "next/link";
import { DosPaneles } from "@/components/chat/dos-paneles";
import { ElegiConsultaExterna } from "@/components/externos/elegi-consulta-externa";
import { FormNuevaConsulta } from "@/components/externos/form-nueva-consulta";
import { ListaConsultasExternas } from "@/components/externos/lista-consultas-externas";
import { exigirConsultasExternos } from "@/lib/auth";
import { listarConsultasInterno, misExternosAsignados } from "@/lib/externos-servidor";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";

export const metadata: Metadata = { title: TEXTOS_EXTERNOS.nuevaConsulta };

export default async function NuevaConsultaExternaInternoPage() {
  const usuario = await exigirConsultasExternos();
  const [consultas, asignados] = await Promise.all([
    listarConsultasInterno(),
    misExternosAsignados(usuario.id),
  ]);
  const puedeAbrir = asignados.length > 0;

  return (
    <DosPaneles
      etiquetaLista={TEXTOS_EXTERNOS.tituloSeccion}
      lista={
        <ListaConsultasExternas
          titulo={TEXTOS_EXTERNOS.tituloSeccion}
          consultas={consultas}
          seleccionadaId={null}
          vista="interno"
          basePath="/consultas-externas"
          puedeAbrir={puedeAbrir}
        />
      }
      detalle={
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          <div className="mensajeria-volver">
            <Link href="/consultas-externas" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
              {TEXTOS_EXTERNOS.volver}
            </Link>
          </div>
          <h3 className="titulo mt-2">{TEXTOS_EXTERNOS.nuevaConsulta}</h3>
          <p className="bajada mb-5">Iniciá un hilo de comunicación con una organización externa.</p>

          {!puedeAbrir ? (
            <p className="aviso aviso-atencion max-w-2xl text-sm">
              {TEXTOS_EXTERNOS.supervisorSoloLectura}
            </p>
          ) : (
            <div className="max-w-2xl">
              <FormNuevaConsulta
                vista="interno"
                organizaciones={asignados.map(({ id, nombre }) => ({ id, nombre }))}
                basePath="/consultas-externas"
              />
            </div>
          )}
        </div>
      }
      vacio={<ElegiConsultaExterna hrefNueva="/consultas-externas/nueva" puedeAbrir={puedeAbrir} />}
    />
  );
}
