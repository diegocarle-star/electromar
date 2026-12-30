import type { Metadata } from "next";
import { exigirAdmin } from "@/lib/auth";
import { VistaAdminHorasExtra } from "@/components/horas-extra/vista-admin";
import { getFeriadosFechas, getHorasExtraAdmin } from "@/lib/horas-extra";
import { TEXTOS_HORAS_EXTRA } from "@/lib/horas-extra/textos";
import { hoyAR } from "@/lib/novedades/fechas";

export const metadata: Metadata = { title: TEXTOS_HORAS_EXTRA.tituloAdmin };

export default async function AdminHorasExtraPage() {
  const usuario = await exigirAdmin();
  const [lista, feriados] = await Promise.all([getHorasExtraAdmin(), getFeriadosFechas()]);
  const hoy = hoyAR();

  return <VistaAdminHorasExtra lista={lista} feriados={[...feriados]} hoy={hoy} yoId={usuario.id} />;
}
