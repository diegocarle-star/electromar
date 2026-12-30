import type { Metadata } from "next";
import { Isotipo, Logo } from "@/components/marca";
import { BotonInstalar } from "@/components/instalar/boton-instalar";
import { TEXTOS as ACERCA } from "@/lib/acerca/textos";
import { FormLogin } from "./form-login";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <div className="grid min-h-dvh grid-cols-1 grid-rows-[auto_1fr] md:grid-rows-none md:grid-cols-[minmax(320px,5fr)_7fr]">
      {/* Panel de marca */}
      {/* Fondo claro: el logo tiene bordó y verde, que sobre un fondo oscuro no se leen. */}
      <aside className="relative isolate flex flex-col overflow-hidden bg-linear-to-br from-rosa-suave via-rosa-suave to-rosa px-6 py-6 md:px-12 md:py-12">
        <Logo ancho={200} prioridad className="h-auto w-36 md:w-52" />
        <span className="mt-2 text-sm font-medium text-gris">Portal interno</span>
        <p className="mt-10 hidden max-w-[22ch] text-[2rem] leading-[1.15] font-semibold tracking-tight text-oscuro md:block">
          Las herramientas del equipo, en un solo lugar.
        </p>
        <p className="mt-4 max-w-[28ch] text-xs leading-relaxed text-gris md:mt-auto md:max-w-none md:pt-8 md:text-[13px]">
          <strong className="block font-semibold text-oscuro">{ACERCA.loginFirma}</strong>
          {ACERCA.loginArea}
        </p>
        <Isotipo
          tamano={288}
          className="pointer-events-none absolute -right-4 -bottom-8 -z-10 h-24 w-24 opacity-20 md:-right-16 md:-bottom-16 md:h-72 md:w-72"
        />
      </aside>

      {/* Formulario */}
      <main className="flex items-center justify-center px-4 py-8 md:px-16 md:py-12">
        <div className="panel w-full max-w-[26rem] p-6 md:p-8">
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-oscuro">
            Entrá al portal
          </h1>
          <p className="mt-2 text-gris">Usá el usuario y la contraseña que te dio Sistemas.</p>
          <FormLogin />
          <p className="mt-8 border-t border-linea-suave pt-5 text-sm leading-relaxed text-gris">
            ¿Te olvidaste la contraseña o todavía no tenés usuario? Pedíselo a Sistemas: las
            cuentas las crean ellos.
          </p>
          <div className="mt-4 flex justify-center">
            <BotonInstalar variante="secundario" />
          </div>
        </div>
      </main>
    </div>
  );
}
