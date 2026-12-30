import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DosPaneles } from "@/components/chat/dos-paneles";
import { ElegiConsultaExterna } from "@/components/externos/elegi-consulta-externa";
import { FormNuevaConsulta } from "@/components/externos/form-nueva-consulta";
import { ListaConsultasExternas } from "@/components/externos/lista-consultas-externas";
import { exigirExterno } from "@/lib/auth";
import { listarConsultasExterno } from "@/lib/externos-servidor";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";

export const metadata: Metadata = { title: TEXTOS_EXTERNOS.nuevaConsulta };

export default async function ExternoNuevaPage() {
  const usuario = await exigirExterno();
  if (!usuario.activo || !usuario.externoActivo) return null;
  if (usuario.debeCambiarClave) redirect("/externo/cuenta?primera=1");

  const consultas = await listarConsultasExterno();
  const titulo = usuario.externoNombre ? `Consultas · ${usuario.externoNombre}` : "Mis consultas";

  return (
    <DosPaneles
      etiquetaLista={titulo}
      lista={
        <ListaConsultasExternas
          titulo={titulo}
          consultas={consultas}
          seleccionadaId={null}
          vista="externo"
          basePath="/externo"
          puedeAbrir
        />
      }
      detalle={
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          <div className="mensajeria-volver">
            <Link href="/externo" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
              {TEXTOS_EXTERNOS.volverExterno}
            </Link>
          </div>
          <h3 className="titulo mt-2">{TEXTOS_EXTERNOS.nuevaConsulta}</h3>
          <p className="bajada mb-5">Escribile directamente al equipo responsable de {TEXTOS_EXTERNOS.entidadInterna}.</p>
          <div className="max-w-2xl">
            <FormNuevaConsulta vista="externo" basePath="/externo" />
          </div>
        </div>
      }
      vacio={<ElegiConsultaExterna hrefNueva="/externo/nueva" puedeAbrir />}
    />
  );
}
