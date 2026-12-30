import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirCoberturas } from "@/lib/auth";
import { getFicha, type Ficha } from "@/lib/coberturas";
import { TEXTOS } from "@/lib/coberturas/textos";
import { rutaVolverCoberturas } from "@/lib/coberturas/validar";
import { FormAfiliado } from "@/components/coberturas/form-afiliado";

// Sin el nombre del afiliado en el título de la pestaña.
export const metadata: Metadata = { title: TEXTOS.tituloEditar };

export default async function EditarAfiliadoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ volver?: string }>;
}) {
  await exigirCoberturas();
  const [{ id: texto }, sp] = await Promise.all([params, searchParams]);
  if (!/^[1-9]\d{0,15}$/.test(texto)) notFound();
  const volver = rutaVolverCoberturas(sp.volver);

  let ficha: Ficha | null = null;
  try {
    ficha = await getFicha(Number(texto));
  } catch (e) {
    console.error("editar afiliado:", e instanceof Error ? e.message : "error");
    return (
      <p role="alert" className="aviso aviso-error max-w-3xl">
        {TEXTOS.errorCarga}
      </p>
    );
  }
  if (!ficha) notFound();

  return (
    <div className="max-w-3xl">
      <h2 className="titulo">{TEXTOS.tituloEditar}</h2>
      <p className="bajada">{ficha.esConfidencial ? ficha.codigoConfidencial : ficha.apellidoNombre}</p>
      <div className="mt-6">
        <FormAfiliado ficha={ficha} volver={volver} />
      </div>
    </div>
  );
}
