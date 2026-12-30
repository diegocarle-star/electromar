import type { Metadata } from "next";
import { exigirCoberturas } from "@/lib/auth";
import { TEXTOS } from "@/lib/coberturas/textos";
import { FormAfiliado } from "@/components/coberturas/form-afiliado";

export const metadata: Metadata = { title: TEXTOS.tituloNuevo };

export default async function NuevoAfiliadoPage() {
  await exigirCoberturas();

  return (
    <div className="max-w-3xl">
      <h2 className="titulo">{TEXTOS.tituloNuevo}</h2>
      <div className="mt-6">
        <FormAfiliado ficha={null} />
      </div>
    </div>
  );
}
