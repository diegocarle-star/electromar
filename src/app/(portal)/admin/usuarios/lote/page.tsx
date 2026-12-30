import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { getDatosAdmin } from "@/lib/admin";
import { FormAltaLote } from "@/components/form-alta-lote";

export const metadata: Metadata = { title: "Alta en lote" };

// La Server Action del alta en lote llama a la Edge Function una vez por persona.
// 60 s es el máximo que admite cualquier plan de Vercel (ver MAXIMO_LOTE).
export const maxDuration = 60;

export default async function AltaLotePage() {
  await exigirAdmin();
  const { usuarios, areas, herramientas } = await getDatosAdmin();

  return (
    <div className="max-w-4xl">
      <Link href="/admin/usuarios" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        Volver a usuarios
      </Link>
      <h2 className="mt-4 titulo">Alta en lote</h2>
      <p className="bajada">
        Pegá la lista de personas y el portal crea las cuentas, cada una con una contraseña provisoria al azar. La tienen
        que cambiar la primera vez que entran.
      </p>

      <section className="mt-8 panel">
        <FormAltaLote
          areas={areas}
          herramientas={herramientas}
          existentes={usuarios.map((u) => u.usuario)}
          nombresExistentes={usuarios.map((u) => u.nombre)}
        />
      </section>
    </div>
  );
}
