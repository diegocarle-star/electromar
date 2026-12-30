import type { Metadata } from "next";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { TabsJornada } from "@/components/mi-jornada/tabs-jornada";
import { VistaMisVacaciones } from "@/components/vacaciones/mis-vacaciones";
import { hoyAR } from "@/lib/novedades/fechas";
import { tienePresenciaActiva } from "@/lib/presencia";
import { getMisVacaciones } from "@/lib/vacaciones";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";

// Título genérico: nunca lleva nombres, motivos ni fechas.
export const metadata: Metadata = { title: T.tab };

export default async function MisVacacionesPage() {
  const usuario = await exigirUsuarioHabilitado();
  const [presenciaActiva, datos] = await Promise.all([
    tienePresenciaActiva(usuario.id),
    getMisVacaciones(usuario.id).catch(() => null),
  ]);

  return (
    <>
      <TabsJornada activa="vacaciones" conPresencia={presenciaActiva} />
      {datos ? (
        <VistaMisVacaciones datos={datos} hoy={hoyAR()} />
      ) : (
        <p role="alert" className="aviso aviso-error">
          {T.errorCarga}
        </p>
      )}
    </>
  );
}
