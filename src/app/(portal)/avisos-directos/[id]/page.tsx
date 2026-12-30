import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DetalleAviso } from "@/components/avisos-directos/detalle";
import { getAviso, tieneAvisosDirectos } from "@/lib/avisos-directos";
import { idDeRuta } from "@/lib/avisos-directos/pantalla";
import { TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import { exigirUsuarioHabilitado } from "@/lib/auth";

export const metadata: Metadata = { title: T.titulo };

export default async function AvisoDirectoPage({ params }: { params: Promise<{ id: string }> }) {
  const [usuario, { id }] = await Promise.all([exigirUsuarioHabilitado(), params]);
  const numero = idDeRuta(id);
  if (numero === null || !(await tieneAvisosDirectos(usuario))) notFound();
  // Ajeno o inexistente dan lo mismo: 404.
  const aviso = await getAviso(numero);
  if (!aviso) notFound();

  // key: lo escrito en un aviso nunca pasa a otro.
  return <DetalleAviso key={aviso.id} aviso={aviso} quienSubeId={usuario.id} />;
}
