import type { Metadata } from "next";
import { getMisConsultas, usuarioParaConsultas } from "@/lib/consultas";
import { TEXTOS } from "@/lib/consultas/textos";
import { DosPaneles } from "@/components/chat/dos-paneles";
import { ElegiConsulta } from "@/components/consultas/elegi-consulta";
import { ListaMisConsultas } from "@/components/consultas/lista-mis-consultas";

export const metadata: Metadata = { title: TEXTOS.misConsultas };

export default async function MisConsultasPage() {
  const usuario = await usuarioParaConsultas();
  // Solo las propias (un admin también ve acá solo las suyas).
  const consultas = await getMisConsultas(usuario.id);

  return (
    <DosPaneles
      etiquetaLista={TEXTOS.misConsultas}
      lista={<ListaMisConsultas consultas={consultas} seleccionadaId={null} />}
      detalle={null}
      vacio={<ElegiConsulta />}
    />
  );
}
