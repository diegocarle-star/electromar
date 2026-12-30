import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/marca";

export const metadata: Metadata = { title: "Página no encontrada" };

// Para direcciones que no existen fuera de las pantallas del portal (sin sesión, el
// proxy ya manda todo al login). Va sin el marco, porque acá no sabemos quién mira.
export default function NoEncontrada() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-papel p-4">
      <div className="panel w-full max-w-[28rem] p-6 text-center md:p-8">
        <Logo ancho={160} className="mx-auto h-auto w-32" />
        <h1 className="mt-6 text-2xl font-bold text-oscuro">No encontramos esta página</h1>
        <p className="mt-2 text-gris">Puede que la dirección esté mal escrita o que la página ya no exista.</p>
        <Link href="/" className="boton mt-6 inline-flex">
          Ir al inicio
        </Link>
      </div>
    </main>
  );
}
