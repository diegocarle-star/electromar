import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { ConvertidorCuadros } from "@/components/cuadros-tarifarios/convertidor-cuadros";
import { TEXTOS } from "@/lib/cuadros-tarifarios/textos";

export const metadata: Metadata = { title: TEXTOS.nombre };

const SLUG = "cuadros-tarifarios";

export default async function CuadrosTarifariosPage() {
  await exigirUsuarioHabilitado();
  // ¿Puede usarla? Lo decide RLS: si no la tiene asignada (y no es admin), no la ve.
  const supabase = await createClient();
  const { data: herramienta } = await supabase
    .from("herramientas")
    .select("nombre")
    .eq("slug", SLUG)
    .maybeSingle();

  if (!herramienta) {
    return (
      <div className="max-w-[60ch]">
        <h2 className="titulo">No tenés acceso a esta herramienta</h2>
        <p className="mt-3 text-gris">Si la necesitás, pedile a Sistemas que te la habilite.</p>
        <Link href="/" className="boton-sec mt-6">
          Volver al inicio
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl">
      <Link href="/" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        Volver al inicio
      </Link>
      <h2 className="mt-4 titulo">{TEXTOS.titulo}</h2>
      <p className="bajada mb-8">{TEXTOS.bajada}</p>
      <ConvertidorCuadros />
    </div>
  );
}
