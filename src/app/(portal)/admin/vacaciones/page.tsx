import type { Metadata } from "next";
import { exigirAdmin } from "@/lib/auth";
import { TarjetaPendiente } from "@/components/vacaciones/pendiente";
import { ZonaResultado } from "@/components/vacaciones/resultado";
import { TabsVacaciones } from "@/components/vacaciones/tabs-admin";
import { getPendientesVacaciones } from "@/lib/vacaciones";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";

// Título genérico: nunca lleva nombres, motivos ni fechas.
export const metadata: Metadata = { title: T.nombre };

export default async function VacacionesPendientesPage() {
  const admin = await exigirAdmin();
  const lista = await getPendientesVacaciones().catch(() => null);

  return (
    <div className="max-w-3xl space-y-6">
      <TabsVacaciones activa="pendientes" />
      <div>
        <h2 className="titulo">{T.pendientes}</h2>
        <p className="bajada">{T.bajadaPendientes}</p>
      </div>
      <ZonaResultado>
        {lista === null ? (
          <p role="alert" className="aviso aviso-error">
            {T.errorCarga}
          </p>
        ) : lista.length === 0 ? (
          <p className="panel text-sm text-gris">{T.sinPendientes}</p>
        ) : (
          <ul className="space-y-4">
            {lista.map((p) => (
              <li key={p.id}>
                <TarjetaPendiente pedido={p} propio={p.perfilId === admin.id} />
              </li>
            ))}
          </ul>
        )}
      </ZonaResultado>
    </div>
  );
}
