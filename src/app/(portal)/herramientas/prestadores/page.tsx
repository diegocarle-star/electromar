import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuarioHabilitado, puedeEditarPrestadores } from "@/lib/auth";
import { obtenerCartilla, obtenerPrestadores } from "@/lib/prestadores";
import { TEXTOS } from "@/lib/prestadores/textos";
import { VistaPrestadores } from "@/components/prestadores/vista-prestadores";

export const metadata: Metadata = { title: TEXTOS.titulo };

const SLUG = "prestadores";

export default async function PrestadoresPage() {
  const supabase = await createClient();
  const usuario = await exigirUsuarioHabilitado();
  // Permisos separados:
  // - Ver: herramienta `prestadores` asignada (o admin, o quien puede editar).
  // - Editar (Relevamiento, Cartilla médica y Farmacias): `perfiles.edita_prestadores`.
  const [{ data: herramienta }, puedeEditar] = await Promise.all([
    supabase.from("herramientas").select("id").eq("slug", SLUG).maybeSingle(),
    puedeEditarPrestadores(usuario),
  ]);

  if (!herramienta && !puedeEditar) {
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

  const [
    { prestadores, registrosAbm, errorLectura },
    { sedesMedicas, farmacias, registrosAbmCartilla, errorLecturaCartilla },
  ] = await Promise.all([obtenerPrestadores(), obtenerCartilla()]);

  return (
    <div className="pantalla-ancha">
      <Link href="/" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TEXTOS.volverInicio}
      </Link>
      <h2 className="mt-4 mb-5 titulo">{TEXTOS.titulo}</h2>

      {(errorLectura || errorLecturaCartilla) && (
        <p role="alert" className="aviso aviso-error mb-6">
          No pudimos cargar {errorLectura ? "el listado de prestadores" : "la cartilla"} en este momento. Verificá que las migraciones estén aplicadas o intentá de nuevo.
        </p>
      )}

      <VistaPrestadores
        prestadores={prestadores}
        registrosAbm={registrosAbm}
        sedesMedicas={sedesMedicas}
        farmacias={farmacias}
        registrosAbmCartilla={registrosAbmCartilla}
        puedeEditar={puedeEditar}
      />
    </div>
  );
}
