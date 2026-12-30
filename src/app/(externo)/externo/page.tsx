import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DosPaneles } from "@/components/chat/dos-paneles";
import { ElegiConsultaExterna } from "@/components/externos/elegi-consulta-externa";
import { ListaConsultasExternas } from "@/components/externos/lista-consultas-externas";
import { exigirExterno } from "@/lib/auth";
import { listarConsultasExterno } from "@/lib/externos-servidor";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";

export const metadata: Metadata = { title: TEXTOS_EXTERNOS.tituloSeccion };

export default async function ExternoPage() {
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
      detalle={null}
      vacio={<ElegiConsultaExterna hrefNueva="/externo/nueva" puedeAbrir />}
    />
  );
}
