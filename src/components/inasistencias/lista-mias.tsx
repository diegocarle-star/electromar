import Link from "next/link";
import { ListaMisPermisos } from "@/components/permisos-horas/lista-mios";
import { NOMBRE_MOTIVO, TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import type { Inasistencia } from "@/lib/inasistencias/tipos";
import { TEXTOS_PERMISOS as TP } from "@/lib/permisos-horas/textos";
import type { PermisoHoras } from "@/lib/permisos-horas/tipos";
import { certificadoPendiente } from "./detalle";
import { ChipEstadoInasistencia } from "./estado-chip";
import { cantidadDias, rangoTexto } from "./formato";

// Los dos pedidos arriba y, en bloques separados, los permisos y los avisos propios
// (más recientes primero; ya vienen ordenados). null: esa lectura falló.
export function ListaMisInasistencias({
  lista,
  permisos,
}: {
  lista: readonly Inasistencia[] | null;
  permisos: readonly PermisoHoras[] | null;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo">{T.tituloMias}</h2>
          <p className="bajada">{T.bajadaMias}</p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <Link href="/mi-jornada/inasistencias/nueva" className="boton min-h-11 w-full sm:w-auto">
            {T.nuevoAviso}
          </Link>
          <Link href="/mi-jornada/inasistencias/permiso/nuevo" className="boton-sec min-h-11 w-full sm:w-auto">
            {TP.nuevoPedido}
          </Link>
        </div>
      </div>
      <p className="aviso max-w-2xl text-sm">{T.privacidadMias}</p>

      <ListaMisPermisos lista={permisos} />

      <section aria-labelledby="ina-mias" className="space-y-3">
        <h3 id="ina-mias" className="subtitulo">
          {TP.tituloBloqueFaltas}
        </h3>
        {lista === null ? (
          <p role="alert" className="aviso aviso-error">
            {T.errorCarga}
          </p>
        ) : lista.length === 0 ? (
          <p className="panel text-sm text-gris">{T.sinAvisos}</p>
        ) : (
          <ul className="space-y-3">
            {lista.map((i) => (
              <li key={i.id}>
                <Link
                  href={`/mi-jornada/inasistencias/${i.id}`}
                  className="panel flex min-h-11 flex-wrap items-center justify-between gap-3 transition-colors hover:bg-rosa-suave"
                >
                  <span>
                    <span className="block font-semibold text-oscuro">
                      {rangoTexto(i.desde, i.hasta)} <span className="font-normal text-gris">({T.dias(cantidadDias(i.desde, i.hasta))})</span>
                    </span>
                    <span className="block text-sm text-gris">{NOMBRE_MOTIVO[i.motivo]}</span>
                    {certificadoPendiente(i) && <span className="block text-sm font-semibold text-bordo">{T.pedidoTitulo}</span>}
                  </span>
                  <ChipEstadoInasistencia estado={i.estado} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
