import Link from "next/link";
import { NOMBRE_MOTIVO } from "@/lib/inasistencias/textos";
import { comprobantePedidoPendiente, cuandoPermiso } from "@/lib/permisos-horas/formato";
import { TEXTOS_PERMISOS as T } from "@/lib/permisos-horas/textos";
import type { PermisoHoras } from "@/lib/permisos-horas/tipos";
import { ChipEstadoPermiso } from "./estado-chip";

// Bloque de permisos propios (ya vienen ordenados). null: no se pudieron leer.
export function ListaMisPermisos({ lista }: { lista: readonly PermisoHoras[] | null }) {
  return (
    <section aria-labelledby="perm-mios" className="space-y-3">
      <h3 id="perm-mios" className="subtitulo">
        {T.tituloBloque}
      </h3>
      {lista === null ? (
        <p role="alert" className="aviso aviso-error">
          {T.errorCarga}
        </p>
      ) : lista.length === 0 ? (
        <p className="panel text-sm text-gris">{T.sinPermisos}</p>
      ) : (
        <ul className="space-y-3">
          {lista.map((p) => (
            <li key={p.id}>
              <Link
                href={`/mi-jornada/inasistencias/permiso/${p.id}`}
                className="panel flex min-h-11 flex-wrap items-center justify-between gap-3 transition-colors hover:bg-rosa-suave"
              >
                <span>
                  <span className="block font-semibold text-oscuro">{cuandoPermiso(p.fecha, p.desde, p.hasta)}</span>
                  <span className="block text-sm text-gris">{NOMBRE_MOTIVO[p.motivo]}</span>
                  {comprobantePedidoPendiente(p) && <span className="block text-sm font-semibold text-bordo">{T.pedidoTitulo}</span>}
                </span>
                <ChipEstadoPermiso estado={p.estado} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
