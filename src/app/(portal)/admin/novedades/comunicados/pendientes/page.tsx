import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { getPendientesConfirmacion } from "@/lib/novedades";
import { TEXTOS } from "@/lib/novedades/textos";
import { EtiquetaImportante } from "@/components/novedades/etiqueta-importante";

export const metadata: Metadata = { title: TEXTOS.pendientesTitulo };

// Vista general de faltantes (F2 de Baltazar): por cada persona activa, los
// comunicados publicados que piden confirmación y todavía no confirmó, con
// enlace a cada uno. Primero quienes deben algo; dentro, los importantes.
export default async function PendientesConfirmacionPage() {
  await exigirAdmin();
  const datos = await getPendientesConfirmacion();
  const conFaltantes = (datos?.personas ?? [])
    .filter((p) => p.faltan.length > 0)
    .sort((a, b) => b.faltan.length - a.faltan.length || a.nombre.localeCompare(b.nombre));
  const alDia = (datos?.personas ?? []).filter((p) => p.faltan.length === 0);

  return (
    <div className="max-w-3xl">
      <Link href="/admin/novedades" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        Volver a novedades
      </Link>
      <h2 className="mt-4 titulo">{TEXTOS.pendientesTitulo}</h2>
      <p className="bajada">{TEXTOS.pendientesBajada}</p>

      <div className="mt-8 space-y-6">
        {!datos ? (
          <p role="alert" className="aviso aviso-error">
            No se pudo cargar quién falta confirmar. Probá de nuevo en un rato.
          </p>
        ) : datos.comunicados === 0 ? (
          <p className="aviso">{TEXTOS.pendientesNinguno}</p>
        ) : (
          <>
            <p className={conFaltantes.length ? "aviso aviso-atencion" : "aviso aviso-ok"}>
              {conFaltantes.length
                ? TEXTOS.pendientesResumen(conFaltantes.length, datos.comunicados)
                : `${TEXTOS.pendientesAlDia}: nadie tiene comunicados sin confirmar.`}
            </p>

            {conFaltantes.length > 0 && (
              <ul className="space-y-4">
                {conFaltantes.map((p) => (
                  <li key={p.id} className="panel">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-lg font-semibold text-oscuro">
                        {p.nombre} <span className="text-sm font-normal text-gris">({p.usuario})</span>
                      </h3>
                      <span className="text-sm font-semibold text-bordo">{TEXTOS.pendientesFaltan(p.faltan.length)}</span>
                    </div>
                    <ul className="mt-3 space-y-1.5">
                      {p.faltan.map((c) => (
                        <li key={c.id} className="flex flex-wrap items-center gap-2">
                          {c.importante && <EtiquetaImportante />}
                          <Link
                            href={`/admin/novedades/comunicados/${c.id}`}
                            className="enlace-accion text-bordo underline-offset-4 hover:underline [overflow-wrap:anywhere]"
                          >
                            {c.titulo}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}

            {alDia.length > 0 && (
              <section aria-labelledby="pendientes-al-dia">
                <h3 id="pendientes-al-dia" className="subtitulo">
                  {TEXTOS.pendientesAlDia}
                </h3>
                <p className="mt-2 text-gris">{alDia.map((p) => p.nombre).join(" · ")}</p>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
