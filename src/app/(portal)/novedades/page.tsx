import type { Metadata } from "next";
import Link from "next/link";
import { getNovedades, usuarioParaNovedades } from "@/lib/novedades";
import { TEXTOS } from "@/lib/novedades/textos";
import { VistaNovedades } from "@/components/novedades/vista-novedades";

export const metadata: Metadata = { title: "Novedades" };

export default async function NovedadesPage() {
  const usuario = await usuarioParaNovedades();
  const datos = await getNovedades(usuario);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo">{TEXTOS.nombre}</h2>
          <p className="bajada">{TEXTOS.bajada}</p>
        </div>
        {usuario.esAdmin && (
          <Link href="/admin/novedades" className="boton-sec">
            {TEXTOS.administrar}
          </Link>
        )}
      </div>
      <div className="mt-8">
        <VistaNovedades datos={datos} />
      </div>
    </>
  );
}
