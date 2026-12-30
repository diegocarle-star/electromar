import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { getComunicadoAdmin } from "@/lib/novedades";
import { fechaCorta, hoyAR } from "@/lib/novedades/fechas";
import { formatearFecha } from "@/lib/reportes";
import { ERRORES_NOVEDADES, TEXTOS } from "@/lib/novedades/textos";
import { archivarComunicado, borrarComunicado, cambiarDestacado, publicarComunicado } from "@/app/(portal)/admin/novedades/acciones";
import { EtiquetaComunicado } from "@/components/novedades/admin";
import { CuerpoComunicado } from "@/components/novedades/cuerpo-comunicado";
import { FormComunicado, FormDestacado } from "@/components/novedades/form-comunicado";
import { EtiquetaImportante } from "@/components/novedades/etiqueta-importante";

export const metadata: Metadata = { title: "Comunicado" };

const AVISOS: Record<string, string> = {
  creado: "Borrador creado. Revisalo y, cuando esté listo, publicalo.",
  guardado: "Borrador guardado.",
  publicado: "Comunicado publicado. Ya lo ven todos los usuarios activos.",
  archivado: "Comunicado archivado. Ya no se muestra en el portal.",
};

export default async function AdminComunicadoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await exigirAdmin();
  const [{ id }, { ok, error }] = await Promise.all([params, searchParams]);
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero <= 0) notFound();

  const detalle = await getComunicadoAdmin(numero);
  if (!detalle) notFound();
  const { comunicado: c, leyeron, faltan } = detalle;
  const total = leyeron.length + faltan.length;

  return (
    <div className="max-w-3xl">
      <Link href="/admin/novedades" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        Volver a novedades
      </Link>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <EtiquetaComunicado estado={c.estado} />
        {c.importante && <EtiquetaImportante />}
        {c.pideConfirmacion && <span className="text-sm text-gris">Pide confirmación de lectura</span>}
      </div>
      <h2 className="mt-2 titulo">{c.titulo}</h2>
      <p className="mt-2 text-sm text-gris">
        {c.autorNombre ? `Lo escribió ${c.autorNombre}` : "Autor sin datos"}
        {c.publicadoEn ? ` · publicado el ${fechaCorta(hoyAR(new Date(c.publicadoEn)))}` : ""}
      </p>

      {ok && AVISOS[ok] && (
        <p role="status" className="aviso aviso-ok mt-6">
          {AVISOS[ok]}
        </p>
      )}
      {error && (
        <p role="alert" className="aviso aviso-error mt-6">
          {ERRORES_NOVEDADES[error] ?? "No se pudo hacer el cambio. Probá de nuevo."}
        </p>
      )}

      {c.estado === "borrador" ? (
        <>
          <div className="mt-8 panel">
            <FormComunicado
              id={c.id}
              inicial={{
                titulo: c.titulo,
                cuerpo: c.cuerpo,
                enlace: c.enlace ?? "",
                pideConfirmacion: c.pideConfirmacion,
                importante: c.importante,
                destacarHasta: c.destacarHasta ?? "",
              }}
            />
          </div>

          <div className="mt-8 flex flex-wrap items-start gap-4">
            <details className="group panel">
              <summary className="boton min-h-11 cursor-pointer list-none [&::-webkit-details-marker]:hidden">Publicar…</summary>
              <form action={publicarComunicado} className="max-w-md space-y-3 px-4 py-4 text-sm">
                <input type="hidden" name="id" value={c.id} />
                <p>
                  Se publica <strong>lo último que guardaste</strong> y lo ven todos los usuarios activos. {TEXTOS.avisoPublicado}
                </p>
                <button type="submit" className="boton min-h-11">Sí, publicar</button>
              </form>
            </details>
            <details className="panel">
              <summary className="boton-sec min-h-11 cursor-pointer list-none [&::-webkit-details-marker]:hidden">Borrar borrador…</summary>
              <form action={borrarComunicado} className="max-w-md space-y-3 px-4 py-4 text-sm">
                <input type="hidden" name="id" value={c.id} />
                <p>Se borra este borrador. No se puede deshacer.</p>
                <button type="submit" className="boton-sec min-h-11">Sí, borrar</button>
              </form>
            </details>
          </div>
        </>
      ) : (
        <>
          <div className="mt-8 panel">
            <CuerpoComunicado cuerpo={c.cuerpo} enlace={c.enlace} />
          </div>
          <p className="mt-4 text-sm text-gris">{TEXTOS.avisoPublicado}</p>

          {c.estado === "publicado" && (
            <div className="mt-8 space-y-6">
              <p>
                <Link href={`/novedades/${c.id}`} className="text-sm font-semibold text-bordo underline-offset-4 hover:underline">
                  Ver cómo lo ve la gente
                </Link>
              </p>
              <FormDestacado id={c.id} valor={c.destacarHasta ?? ""} accion={cambiarDestacado} />
              <details className="panel">
                <summary className="boton-sec min-h-11 cursor-pointer list-none [&::-webkit-details-marker]:hidden">Archivar…</summary>
                <form action={archivarComunicado} className="max-w-md space-y-3 px-4 py-4 text-sm">
                  <input type="hidden" name="id" value={c.id} />
                  <p>Deja de verse en el portal (las lecturas quedan registradas). Un archivado no se vuelve a publicar.</p>
                  <button type="submit" className="boton-sec min-h-11">Sí, archivar</button>
                </form>
              </details>
            </div>
          )}

          <section aria-labelledby="titulo-lecturas" className="mt-10">
            <h3 id="titulo-lecturas" className="text-xl font-semibold text-oscuro">
              {c.pideConfirmacion ? "Confirmaron la lectura" : "Lo leyeron"}: {TEXTOS.lecturas(leyeron.length, total)}
            </h3>
            <p className="mt-1 text-sm text-gris">Cuenta los usuarios activos de hoy.</p>
            <div className="mt-4 grid gap-6 sm:grid-cols-2">
              <div>
                <h4 className="mb-2 font-semibold text-tinta">Sí ({leyeron.length})</h4>
                <ul className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta text-sm">
                  {leyeron.length === 0 && <li className="px-4 py-3 text-gris">Nadie todavía.</li>}
                  {leyeron.map((p) => (
                    <li key={p.id} className="border-b border-linea px-4 py-2.5 last:border-b-0">
                      <span className="font-semibold text-tinta">{p.nombre}</span>
                      <span className="block text-gris">{formatearFecha(p.leidoEn)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="mb-2 font-semibold text-tinta">Todavía no ({faltan.length})</h4>
                <ul className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta text-sm">
                  {faltan.length === 0 && <li className="px-4 py-3 text-gris">Ya lo leyeron todos.</li>}
                  {faltan.map((p) => (
                    <li key={p.id} className="border-b border-linea px-4 py-2.5 last:border-b-0">
                      <span className="font-semibold text-tinta">{p.nombre}</span>
                      <span className="block text-gris">{p.usuario}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
