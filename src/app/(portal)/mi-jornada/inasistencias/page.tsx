import type { Metadata } from "next";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { TabsJornada } from "@/components/mi-jornada/tabs-jornada";
import { ListaMisInasistencias } from "@/components/inasistencias/lista-mias";
import { getMisInasistencias } from "@/lib/inasistencias";
import { TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import { getMisPermisos } from "@/lib/permisos-horas";
import { tienePresenciaActiva } from "@/lib/presencia";

// Título genérico: nunca lleva nombres, motivos ni fechas.
export const metadata: Metadata = { title: T.tab };

export default async function MisInasistenciasPage() {
  const usuario = await exigirUsuarioHabilitado();
  // Cada lectura falla por separado: su bloque muestra el error y el otro sigue.
  const [presenciaActiva, lista, permisos] = await Promise.all([
    tienePresenciaActiva(usuario.id),
    getMisInasistencias(usuario.id).catch(() => null),
    getMisPermisos(usuario.id).catch(() => null),
  ]);

  return (
    <>
      <TabsJornada activa="inasistencias" conPresencia={presenciaActiva} />
      <ListaMisInasistencias lista={lista} permisos={permisos} />
    </>
  );
}
