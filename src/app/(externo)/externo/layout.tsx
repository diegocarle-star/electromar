import Link from "next/link";
import type { ReactNode } from "react";
import { cerrarSesion } from "@/app/(portal)/acciones";
import { EscuchaChat } from "@/components/chat/escucha-chat";
import { AvisoPrivacidadExterno } from "@/components/externos/aviso-privacidad-externo";
import { Logo } from "@/components/marca";
import { exigirExterno } from "@/lib/auth";
import { aceptoPrivacidadExterna } from "@/lib/externos-servidor";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";

export default async function ExternoLayout({ children }: { children: ReactNode }) {
  const usuario = await exigirExterno({ permitirProvisoria: true });
  const habilitado = usuario.activo && usuario.externoActivo && usuario.externoId !== null;
  const acepto = habilitado && !usuario.debeCambiarClave ? await aceptoPrivacidadExterna(usuario.id) : true;

  return (
    <div className="flex min-h-dvh flex-col bg-fondo">
      <header className="border-b border-linea-suave bg-superficie">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/externo" className="shrink-0">
              <Logo ancho={112} prioridad />
            </Link>
            <div className="min-w-0 border-l border-linea-suave pl-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-gris">Portal externo</p>
              <p className="truncate text-sm font-bold text-oscuro">
                {usuario.externoNombre ?? TEXTOS_EXTERNOS.entidadInterna}
              </p>
            </div>
          </div>

          <nav aria-label="Menú externo" className="flex flex-wrap items-center gap-2 sm:gap-3">
            {habilitado && !usuario.debeCambiarClave && (
              <Link href="/externo" className="boton-sec min-h-10 text-sm">
                Consultas
              </Link>
            )}
            <Link href="/externo/cuenta" className="boton-sec min-h-10 text-sm">
              Mi cuenta
            </Link>
            <form action={cerrarSesion}>
              <button type="submit" className="boton-sec min-h-10 text-sm">
                Salir
              </button>
            </form>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col px-4 py-4 sm:px-6">
        {!habilitado ? (
          <section className="panel max-w-xl">
            <h1 className="titulo">Acceso externo deshabilitado</h1>
            <p className="aviso aviso-error mt-4">
              Tu cuenta o tu organización externa no se encuentra activa en este momento. Comunicate con{" "}
              {TEXTOS_EXTERNOS.entidadInterna} para más información.
            </p>
          </section>
        ) : (
          <>
            {!usuario.debeCambiarClave && (
              <>
                <EscuchaChat
                  usuarioId={usuario.id}
                  esAdmin={false}
                  canalExternoId={usuario.externoId ?? undefined}
                />
                {!acepto && <AvisoPrivacidadExterno />}
              </>
            )}
            {children}
          </>
        )}
      </main>
    </div>
  );
}
