import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { tieneAvisosDirectos } from "@/lib/avisos-directos";
import { TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import { exigirUsuarioHabilitado } from "@/lib/auth";

// Título fijo: nunca lleva nombres ni datos del aviso.
export const metadata: Metadata = { title: T.titulo };

// Sin aviso abierto. A propósito no se abre ninguno solo: abrirlo apagaría una
// novedad que nadie leyó.
export default async function AvisosDirectosPage() {
  const usuario = await exigirUsuarioHabilitado();
  if (!(await tieneAvisosDirectos(usuario))) notFound();

  return (
    <p className="avd-vacio">
      <strong>{T.elegiAviso}</strong>
      {T.elegiAvisoAyuda}
    </p>
  );
}
