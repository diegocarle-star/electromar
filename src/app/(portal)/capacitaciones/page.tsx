import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { getCantidadPorSerie } from "@/lib/capacitaciones";
import { DATOS_SERIE, SERIES } from "@/lib/capacitaciones/series";
import { IconoHerramienta } from "@/components/icono-herramienta";
import { Icono } from "@/components/marco/icono";

export const metadata: Metadata = { title: "Capacitaciones" };

// Apartado Capacitaciones: primero se elige cuáles ver (IA, Multisoft o Botmaker).
// Las tarjetas usan las mismas clases que las herramientas del inicio.
export default async function CapacitacionesPage() {
  const usuario = await exigirUsuarioHabilitado();
  const cantidad = await getCantidadPorSerie();

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo">Capacitaciones</h2>
          <p className="bajada">Elegí qué capacitaciones querés ver.</p>
        </div>
        {usuario.esAdmin && (
          <Link href="/admin/capacitaciones" className="boton-sec">
            Administrar
          </Link>
        )}
      </div>

      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {SERIES.map((serie, i) => {
          const d = DATOS_SERIE[serie];
          const n = cantidad[serie];
          return (
            <li key={serie}>
              <Link href={d.ruta} className="tarjeta">
                <IconoHerramienta
                  slug={d.dibujo}
                  className={`tarjeta-dibujo ${i % 2 === 0 ? "chip-rosa" : "chip-verde"}`}
                  claseDibujo="h-[22px] w-[22px]"
                />
                <span className="min-w-0 flex-1">
                  <span className="tarjeta-nombre">{d.nombre}</span>
                  <span className="tarjeta-nota">{d.resumen}</span>
                  <span className="tarjeta-nota">
                    {n === 0 ? "Todavía no hay" : `${n} ${n === 1 ? d.unidad[0] : d.unidad[1]}`}
                  </span>
                </span>
                <span className="tarjeta-flecha" aria-hidden="true">
                  <Icono nombre="flecha" className="h-4 w-4" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
