import type { Metadata } from "next";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { TabsJornada } from "@/components/mi-jornada/tabs-jornada";
import { VistaMisHorasExtra } from "@/components/horas-extra/vista-mias";
import { getFeriadosFechas, getMisHorasExtra } from "@/lib/horas-extra";
import { TEXTOS_HORAS_EXTRA } from "@/lib/horas-extra/textos";
import { hoyAR } from "@/lib/novedades/fechas";
import { tienePresenciaActiva } from "@/lib/presencia";

export const metadata: Metadata = { title: TEXTOS_HORAS_EXTRA.tituloMias };

export default async function MisHorasExtraPage() {
  const usuario = await exigirUsuarioHabilitado();
  const [presenciaActiva, lista, feriados] = await Promise.all([
    tienePresenciaActiva(usuario.id),
    getMisHorasExtra(usuario.id),
    getFeriadosFechas(),
  ]);
  const hoy = hoyAR();

  return (
    <>
      <TabsJornada activa="horas-extra" conPresencia={presenciaActiva} />
      <VistaMisHorasExtra lista={lista} feriados={[...feriados]} hoy={hoy} />
    </>
  );
}
