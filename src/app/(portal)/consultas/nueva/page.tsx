import type { Metadata } from "next";
import Link from "next/link";
import { getHerramientas } from "@/lib/herramientas";
import { getMisConsultas, usuarioParaConsultas } from "@/lib/consultas";
import { TEXTOS } from "@/lib/consultas/textos";
import { DosPaneles } from "@/components/chat/dos-paneles";
import { ElegiConsulta } from "@/components/consultas/elegi-consulta";
import { FormConsulta } from "@/components/consultas/form-consulta";
import { ListaMisConsultas } from "@/components/consultas/lista-mis-consultas";

export const metadata: Metadata = { title: TEXTOS.nuevaConsulta };

export default async function NuevaConsultaPage() {
  const [usuario, herramientas] = await Promise.all([usuarioParaConsultas(), getHerramientas()]);
  const consultas = await getMisConsultas(usuario.id);

  return (
    <DosPaneles
      etiquetaLista={TEXTOS.misConsultas}
      lista={<ListaMisConsultas consultas={consultas} seleccionadaId={null} />}
      detalle={
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          <div className="mensajeria-volver">
            <Link href="/consultas" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
              {TEXTOS.volver}
            </Link>
          </div>
          <h3 className="titulo mt-2">{TEXTOS.nuevaConsulta}</h3>
          <p className="bajada mb-6">{TEXTOS.bajadaFormulario}</p>
          <div className="max-w-2xl">
            <FormConsulta herramientas={herramientas.map(({ id, nombre }) => ({ id, nombre }))} />
          </div>
        </div>
      }
      vacio={<ElegiConsulta />}
    />
  );
}
