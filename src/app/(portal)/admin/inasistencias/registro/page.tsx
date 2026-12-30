import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { TablaRegistro } from "@/components/inasistencias/vista-admin";
import { TablaRegistroPermisos } from "@/components/permisos-horas/vista-admin";
import { getInasistenciasAdmin } from "@/lib/inasistencias";
import { mesesParaSelector, registroDelMes } from "@/lib/inasistencias/registro";
import { TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import { hoyAR } from "@/lib/novedades/fechas";
import { getPermisosAdmin } from "@/lib/permisos-horas";
import { registroPermisosDelMes } from "@/lib/permisos-horas/registro";
import { TEXTOS_PERMISOS as TP } from "@/lib/permisos-horas/textos";

export const metadata: Metadata = { title: T.tituloRegistro };

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

export default async function RegistroInasistenciasPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await exigirAdmin();
  const params = await searchParams;
  const hoy = hoyAR();
  const mes = params.mes && MES.test(params.mes) ? params.mes : hoy.slice(0, 7);
  const [lista, permisos] = await Promise.all([
    getInasistenciasAdmin({ mes }).catch(() => null),
    getPermisosAdmin({ mes }).catch(() => null),
  ]);

  return (
    <div className="pantalla-ancha">
      <Link href="/admin/inasistencias" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {T.volverAdmin}
      </Link>
      <h2 className="titulo mt-4">{T.tituloRegistro}</h2>

      <form method="get" action="/admin/inasistencias/registro" className="mt-6 flex flex-wrap items-end gap-3" aria-label={T.ariaMes}>
        <div>
          <label htmlFor="ina-r-mes" className="mb-1.5 block text-sm font-semibold">
            {T.mes}
          </label>
          <select id="ina-r-mes" name="mes" className="campo min-h-11 w-52" defaultValue={mes}>
            {mesesParaSelector(hoy, 12, 3, mes).map((m) => (
              <option key={m.valor} value={m.valor}>
                {m.etiqueta}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="boton-sec min-h-11">
          {T.filtrar}
        </button>
      </form>

      <section aria-labelledby="ina-r-faltas" className="mt-8 space-y-3">
        <h3 id="ina-r-faltas" className="subtitulo">
          {TP.tituloBloqueFaltas}
        </h3>
        <p className="text-sm text-gris">{T.bajadaRegistro}</p>
        {lista ? (
          <TablaRegistro filas={registroDelMes(lista, mes)} />
        ) : (
          <p role="alert" className="aviso aviso-error">
            {T.errorCarga}
          </p>
        )}
      </section>

      <section aria-labelledby="perm-r" className="mt-8 space-y-3">
        <h3 id="perm-r" className="subtitulo">
          {TP.tituloBloque}
        </h3>
        {permisos ? (
          <TablaRegistroPermisos filas={registroPermisosDelMes(permisos, mes)} />
        ) : (
          <p role="alert" className="aviso aviso-error">
            {TP.errorCarga}
          </p>
        )}
      </section>
    </div>
  );
}
