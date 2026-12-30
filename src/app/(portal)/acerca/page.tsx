import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { Icono } from "@/components/marco/icono";
import { TEXTOS as ACERCA } from "@/lib/acerca/textos";

export const metadata: Metadata = { title: ACERCA.titulo };

export default async function AcercaPage() {
  // Exige sesión válida y que haya cambiado la contraseña si era provisoria.
  await exigirUsuarioHabilitado();

  return (
    <div className="max-w-[780px]">
      <h2 className="titulo">{ACERCA.titulo}</h2>
      <p className="bajada">{ACERCA.bajada}</p>

      <h3 className="subtitulo mt-6 mb-2.5">{ACERCA.desarrolloTitulo}</h3>
      <section className="panel" aria-label={ACERCA.desarrolloTitulo}>
        <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {ACERCA.autores.map((autor) => (
            <li key={autor.nombre} className="flex items-center gap-3.5">
              <span
                className="grid h-12 w-12 flex-none place-items-center rounded-full bg-rosa text-[15px] font-bold tracking-[-0.01em] text-bordo"
                aria-hidden="true"
              >
                {autor.iniciales}
              </span>
              <div className="min-w-0">
                <h4 className="text-base leading-tight font-semibold text-oscuro">{autor.nombre}</h4>
                <p className="mt-0.5 text-[13.5px] font-medium text-gris">{ACERCA.rolAutor}</p>
              </div>
            </li>
          ))}
        </ul>

        <p className="mt-4 border-t border-linea-suave pt-3.5 text-[14.5px] leading-relaxed text-tinta">
          {ACERCA.desarrolloDetalle}
        </p>
      </section>

      <h3 className="subtitulo mt-6 mb-2.5">{ACERCA.modulosTitulo}</h3>
      <section className="panel" aria-label={ACERCA.modulosTitulo}>
        <ul className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
          {ACERCA.modulos.map((modulo) => (
            <li key={modulo.titulo} className="flex items-start gap-3">
              <span
                className={`grid h-10 w-10 flex-none place-items-center rounded-[var(--radius-medio)] ${
                  modulo.tono === "rosa" ? "chip-rosa" : "chip-verde"
                }`}
                aria-hidden="true"
              >
                <Icono nombre={modulo.icono} />
              </span>
              <div className="min-w-0">
                <p className="text-[14.5px] leading-snug font-semibold text-oscuro">{modulo.titulo}</p>
                <p className="mt-0.5 text-[13.5px] leading-snug text-gris">{modulo.detalle}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className="otra">
        <span className="otra-icono" aria-hidden="true">
          <Icono nombre="bombilla" />
        </span>
        <span className="otra-texto">
          <b>{ACERCA.sugerenciaTitulo}</b> {ACERCA.sugerenciaDetalle}
        </span>
        <Link href="/consultas/nueva" className="boton otra-boton">
          {ACERCA.sugerenciaBoton} <span aria-hidden="true">→</span>
        </Link>
      </div>

      <p className="mt-4 text-[12.5px] text-gris">{ACERCA.piePagina}</p>
    </div>
  );
}
