import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { obtenerEstadoAranceles } from "@/lib/aranceles";
import { TEXTOS } from "@/lib/aranceles/textos";
import { VistaAranceles } from "@/components/aranceles/vista-aranceles";

export const metadata: Metadata = { title: TEXTOS.titulo };

const SLUG = "aranceles";

export default async function ArancelesPage() {
  const supabase = await createClient();
  const usuario = await exigirUsuarioHabilitado();

  const { data: herramienta } = await supabase
    .from("herramientas")
    .select("id")
    .eq("slug", SLUG)
    .eq("activa", true)
    .maybeSingle();

  if (!herramienta && !usuario.esAdmin) {
    return (
      <div className="max-w-[60ch]">
        <h2 className="titulo">{TEXTOS.sinAccesoTitulo}</h2>
        <p className="mt-3 text-gris">{TEXTOS.sinAccesoDetalle}</p>
        <Link href="/" className="boton-sec mt-6">
          {TEXTOS.volverInicio}
        </Link>
      </div>
    );
  }

  const { ultimoLote, convenios, errorLectura } = await obtenerEstadoAranceles();

  return (
    <div className="pantalla-ancha">
      <Link
        href="/"
        className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline"
      >
        {TEXTOS.volverInicio}
      </Link>
      <h2 className="mt-4 mb-2 titulo">{TEXTOS.titulo}</h2>
      <p className="mb-5 text-sm text-gris max-w-[75ch]">{TEXTOS.subtituloPiloto}</p>

      {errorLectura && (
        <p role="alert" className="aviso aviso-error mb-6">
          No pudimos cargar los aranceles en este momento. Verificá que la migración esté aplicada o intentá de nuevo.
        </p>
      )}

      <VistaAranceles
        ultimoLote={ultimoLote}
        convenios={convenios}
        esAdmin={usuario.esAdmin}
      />
    </div>
  );
}
