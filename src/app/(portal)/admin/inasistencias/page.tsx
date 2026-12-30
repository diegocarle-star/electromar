import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { FiltrosInasistencias, TablaInasistencias } from "@/components/inasistencias/vista-admin";
import { TablaPermisos } from "@/components/permisos-horas/vista-admin";
import { getInasistenciasAdmin, getPersonasParaFiltro } from "@/lib/inasistencias";
import { mesesParaSelector } from "@/lib/inasistencias/registro";
import { TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import { ESTADOS_INASISTENCIA, type EstadoInasistencia } from "@/lib/inasistencias/tipos";
import { hoyAR } from "@/lib/novedades/fechas";
import { getPermisosAdmin } from "@/lib/permisos-horas";
import { TEXTOS_PERMISOS as TP } from "@/lib/permisos-horas/textos";

export const metadata: Metadata = { title: T.tituloAdmin };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

export default async function InasistenciasAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ persona?: string; estado?: string; mes?: string }>;
}) {
  await exigirAdmin();
  const params = await searchParams;
  // Solo se usan filtros con forma válida; cualquier otra cosa se ignora.
  const persona = params.persona && UUID.test(params.persona) ? params.persona : undefined;
  const estado = ESTADOS_INASISTENCIA.includes(params.estado as EstadoInasistencia) ? (params.estado as EstadoInasistencia) : undefined;
  const mes = params.mes && MES.test(params.mes) ? params.mes : undefined;

  // El estado es un filtro de faltas: con uno elegido no se muestran permisos.
  const [personas, lista, permisos] = await Promise.all([
    getPersonasParaFiltro(),
    getInasistenciasAdmin({ persona, estado, mes }).catch(() => null),
    estado ? [] : getPermisosAdmin({ persona, mes }).catch(() => null),
  ]);

  return (
    <div className="pantalla-ancha">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo">{T.tituloAdmin}</h2>
          <p className="bajada">{T.bajadaAdmin}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/admin/inasistencias/registro" className="boton-sec min-h-11">
            {T.registro}
          </Link>
          <Link href="/admin/inasistencias/nueva" className="boton min-h-11">
            {T.cargarPorOtra}
          </Link>
          <Link href="/admin/inasistencias/permiso/nuevo" className="boton-sec min-h-11">
            {TP.cargarPorOtra}
          </Link>
        </div>
      </div>

      <div className="mt-8">
        <FiltrosInasistencias personas={personas} meses={mesesParaSelector(hoyAR(), 12, 3, mes)} persona={persona} estado={estado} mes={mes} />
      </div>

      <section aria-labelledby="perm-admin" className="mt-8 space-y-3">
        <h3 id="perm-admin" className="subtitulo">
          {TP.tituloBloque}
        </h3>
        {estado ? (
          <p className="text-sm text-gris">{TP.soloConEstado}</p>
        ) : permisos === null ? (
          <p role="alert" className="aviso aviso-error">
            {TP.errorCarga}
          </p>
        ) : (
          <TablaPermisos lista={permisos} conFiltros={Boolean(persona || mes)} />
        )}
      </section>

      <section aria-labelledby="ina-admin" className="mt-8 space-y-3">
        <h3 id="ina-admin" className="subtitulo">
          {TP.tituloBloqueFaltas}
        </h3>
        {lista === null ? (
          <p role="alert" className="aviso aviso-error">
            {T.errorCarga}
          </p>
        ) : (
          <TablaInasistencias lista={lista} conFiltros={Boolean(persona || estado || mes)} />
        )}
      </section>
    </div>
  );
}
