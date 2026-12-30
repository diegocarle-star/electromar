import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Bandeja } from "@/components/avisos-directos/bandeja";
import { getDestinatarios, getResumenAvisos, tieneAvisosDirectos } from "@/lib/avisos-directos";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { buscarAvisos } from "./acciones";

// Las secciones y la lista, al lado del aviso abierto. Un layout no se vuelve a
// ejecutar al pasar de un aviso a otro: cada página controla el acceso por su cuenta.
export default async function AvisosDirectosLayout({ children }: { children: ReactNode }) {
  const usuario = await exigirUsuarioHabilitado();
  if (!(await tieneAvisosDirectos(usuario))) notFound();
  // La primera página sin filtros. Cambia con cada refresco en vivo.
  const [destinatarios, resumen, inicial] = await Promise.all([getDestinatarios(), getResumenAvisos(), buscarAvisos({}, 1)]);

  return (
    <Bandeja inicial={inicial} resumen={resumen} destinatarios={destinatarios} quienSubeId={usuario.id}>
      {children}
    </Bandeja>
  );
}
