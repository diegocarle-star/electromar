import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getComunicadoPublicado, usuarioParaNovedades } from "@/lib/novedades";
import { fechaCorta, hoyAR } from "@/lib/novedades/fechas";
import { formatearFecha } from "@/lib/reportes";
import { TEXTOS } from "@/lib/novedades/textos";
import { CuerpoComunicado } from "@/components/novedades/cuerpo-comunicado";
import { BotonConfirmarLectura, MarcarLeidoAlAbrir } from "@/components/novedades/lectura";
import { EtiquetaImportante } from "@/components/novedades/etiqueta-importante";

export const metadata: Metadata = { title: "Comunicado" };

export default async function ComunicadoPage({ params }: { params: Promise<{ id: string }> }) {
  const [usuario, { id }] = await Promise.all([usuarioParaNovedades(), params]);
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero <= 0) notFound();

  // Solo publicados (también para un admin: los borradores se ven en su
  // panel). Un borrador, uno archivado o uno que no existe dan 404, sin
  // distinguir entre ellos.
  const c = await getComunicadoPublicado(numero, usuario.id);
  if (!c) notFound();

  return (
    <article className="max-w-3xl">
      <Link href="/novedades" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TEXTOS.volver}
      </Link>
      {c.importante && <EtiquetaImportante className="mt-4" />}
      <h2 className={`titulo ${c.importante ? "mt-2" : "mt-4"}`}>
        {c.titulo}
      </h2>
      <p className="mt-2 text-sm text-gris">
        {TEXTOS.publicado} el {c.publicadoEn ? fechaCorta(hoyAR(new Date(c.publicadoEn))) : ""}
        {c.autorNombre ? ` · ${c.autorNombre}` : ""}
      </p>

      <div className="mt-6">
        <CuerpoComunicado cuerpo={c.cuerpo} enlace={c.enlace} />
      </div>

      {c.pideConfirmacion && (
        <div className="mt-8 border-t border-linea pt-6">
          {c.leidoEn ? (
            <p className="text-sm font-semibold text-ok">{TEXTOS.confirmado(formatearFecha(c.leidoEn))}</p>
          ) : (
            <BotonConfirmarLectura comunicadoId={c.id} />
          )}
        </div>
      )}
      {!c.pideConfirmacion && !c.leidoEn && <MarcarLeidoAlAbrir comunicadoId={c.id} />}
    </article>
  );
}
