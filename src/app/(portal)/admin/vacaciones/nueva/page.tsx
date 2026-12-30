import type { Metadata } from "next";
import { exigirAdmin } from "@/lib/auth";
import { FormPedido } from "@/components/vacaciones/form-pedido";
import { TabsVacaciones } from "@/components/vacaciones/tabs-admin";
import { hoyAR } from "@/lib/novedades/fechas";
import { getPersonasVacaciones } from "@/lib/vacaciones";
import { anioDeLaUrl } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";

export const metadata: Metadata = { title: T.nombre };

// El saldo de cada persona en el período en curso y el siguiente, para la vista
// previa. Lo propio no está: se pide en Mi jornada y lo resuelve otro.
async function personasParaCargar(anio: number, adminId: string) {
  const [actual, siguiente] = await Promise.all([getPersonasVacaciones(anio), getPersonasVacaciones(anio + 1)]);
  const delSiguiente = new Map(siguiente.map((p) => [p.perfilId, p.saldo]));
  return actual
    .filter((p) => p.perfilId !== adminId)
    .map((p) => {
      const otro = delSiguiente.get(p.perfilId);
      return { id: p.perfilId, nombre: p.nombre, saldos: otro ? [p.saldo, otro] : [p.saldo] };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

export default async function CargarVacacionesPage() {
  const admin = await exigirAdmin();
  const hoy = hoyAR();
  const personas = await personasParaCargar(anioDeLaUrl(undefined, hoy), admin.id).catch(() => null);

  return (
    <div className="max-w-3xl space-y-6">
      <TabsVacaciones activa="nueva" />
      <div>
        <h2 className="titulo">{T.cargarTitulo}</h2>
        <p className="bajada">{T.cargarBajada}</p>
      </div>
      {personas ? (
        <FormPedido hoy={hoy} personas={personas} />
      ) : (
        <p role="alert" className="aviso aviso-error">
          {T.errorCarga}
        </p>
      )}
    </div>
  );
}
