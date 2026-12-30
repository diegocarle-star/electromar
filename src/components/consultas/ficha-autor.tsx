import { formatearFecha } from "@/lib/reportes";
import type { Consulta, FiltroAdmin } from "@/lib/consultas";
import { TEXTOS } from "@/lib/consultas/textos";
import { BotonesEstado } from "@/components/consultas/botones-estado";

// Arriba del chat de admin, plegable para dejarle lugar a los mensajes: quién
// escribió (la "foto" guardada al abrir la consulta) y los botones para
// cambiar el estado a mano. Abierta si el último cambio de estado falló.
export function FichaAutor({
  consulta,
  filtro,
  error,
}: {
  consulta: Consulta;
  filtro: FiltroAdmin;
  error?: boolean;
}) {
  return (
    <details className="group" open={error}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 truncate font-semibold text-tinta">
          {consulta.autorNombre ?? TEXTOS.usuarioBorrado}
          {consulta.autorUsuario && <span className="ml-2 font-normal text-gris">{consulta.autorUsuario}</span>}
        </span>
        <span className="shrink-0 text-sm font-semibold text-bordo group-open:hidden">{TEXTOS.verFicha}</span>
        <span className="hidden shrink-0 text-sm font-semibold text-bordo group-open:inline">{TEXTOS.ocultarFicha}</span>
      </summary>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-sm">
        <dt className="text-gris">{TEXTOS.area}</dt>
        <dd>{consulta.autorAreas ?? <span className="text-gris">{TEXTOS.sinArea}</span>}</dd>
        <dt className="text-gris">{TEXTOS.herramienta}</dt>
        <dd>{consulta.herramienta ?? <span className="text-gris">{TEXTOS.ningunaHerramienta}</span>}</dd>
      </dl>

      {error && (
        <p role="alert" className="aviso aviso-error mt-4 text-error">
          {TEXTOS.errorEstado}
        </p>
      )}

      <div className="mt-4 mb-2 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-linea pt-4">
        <BotonesEstado id={consulta.id} estado={consulta.estado} filtro={filtro} />
        {consulta.actualizadoEn && (
          <p className="text-sm text-gris">
            {TEXTOS.ultimoCambio}: {formatearFecha(consulta.actualizadoEn)}
            {consulta.actualizadoPor && ` por ${consulta.actualizadoPor}`}
          </p>
        )}
      </div>
    </details>
  );
}
