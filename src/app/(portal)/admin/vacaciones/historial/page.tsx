import type { Metadata } from "next";
import { exigirAdmin } from "@/lib/auth";
import { FiltrosHistorial } from "@/components/vacaciones/filtros-historial";
import { PedidosAdmin } from "@/components/vacaciones/lista-pedidos";
import { ZonaResultado } from "@/components/vacaciones/resultado";
import { TabsVacaciones } from "@/components/vacaciones/tabs-admin";
import { getPersonasParaFiltro } from "@/lib/inasistencias";
import { hoyAR } from "@/lib/novedades/fechas";
import { getHistorialVacaciones } from "@/lib/vacaciones";
import { aniosElegibles, filtrosDeLaUrl } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";

export const metadata: Metadata = { title: T.nombre };

export default async function HistorialVacacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ persona?: string | string[]; anio?: string | string[]; estado?: string | string[] }>;
}) {
  const admin = await exigirAdmin();
  const hoy = hoyAR();
  const filtros = filtrosDeLaUrl(await searchParams, hoy);
  const [personas, pedidos] = await Promise.all([getPersonasParaFiltro(), getHistorialVacaciones(filtros).catch(() => null)]);

  return (
    <div className="max-w-3xl space-y-6">
      <TabsVacaciones activa="historial" />
      <h2 className="titulo">{T.historial}</h2>
      <FiltrosHistorial personas={personas} anios={aniosElegibles(hoy)} filtros={filtros} />
      <ZonaResultado>
        {pedidos ? (
          <PedidosAdmin
            pedidos={pedidos}
            adminId={admin.id}
            conNombre
            vacio={Object.keys(filtros).length > 0 ? T.sinResultados : T.sinPedidos}
          />
        ) : (
          <p role="alert" className="aviso aviso-error">
            {T.errorCarga}
          </p>
        )}
      </ZonaResultado>
    </div>
  );
}
