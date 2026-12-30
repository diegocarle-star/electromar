import type { Metadata } from "next";
import { exigirAdmin } from "@/lib/auth";
import { ListaPersonas } from "@/components/vacaciones/lista-personas";
import { SelectorAnio } from "@/components/vacaciones/selector-anio";
import { TabsVacaciones } from "@/components/vacaciones/tabs-admin";
import { hoyAR } from "@/lib/novedades/fechas";
import { getPersonasVacaciones } from "@/lib/vacaciones";
import { anioDeLaUrl, aniosElegibles } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";

export const metadata: Metadata = { title: T.nombre };

export default async function VacacionesPersonasPage({ searchParams }: { searchParams: Promise<{ anio?: string | string[] }> }) {
  await exigirAdmin();
  const hoy = hoyAR();
  const anio = anioDeLaUrl((await searchParams).anio, hoy);
  const personas = await getPersonasVacaciones(anio).catch(() => null);

  return (
    <div className="pantalla-ancha space-y-6">
      <TabsVacaciones activa="personas" />
      <div>
        <h2 className="titulo">{T.personas}</h2>
        <p className="bajada">{T.bajadaPersonas}</p>
      </div>
      <SelectorAnio accion="/admin/vacaciones/personas" anio={anio} anios={aniosElegibles(hoy)} />
      {personas ? (
        <ListaPersonas personas={personas} />
      ) : (
        <p role="alert" className="aviso aviso-error">
          {T.errorCarga}
        </p>
      )}
    </div>
  );
}
