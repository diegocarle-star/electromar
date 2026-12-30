import Link from "next/link";
import { TEXTOS } from "@/lib/coberturas/textos";

// Franja del inicio para quien gestiona coberturas: cuántos formularios de
// cronicidad están vencidos o por vencer. Solo el número: ningún dato de nadie.
// Con 0 (o sin el permiso) no se muestra nada.
export function FranjaCronicidad({ cantidad }: { cantidad: number }) {
  if (cantidad <= 0) return null;
  return (
    <section
      aria-label={TEXTOS.nombre}
      className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[var(--radius-medio)] border border-borde-atencion bg-rosa-suave px-4 py-3"
    >
      <div className="min-w-[14rem] flex-1">
        <p className="text-[15px] font-semibold text-oscuro">{TEXTOS.franjaTitulo(cantidad)}</p>
        <p className="mt-0.5 text-sm text-gris">{TEXTOS.franjaBajada}</p>
      </div>
      <Link href="/coberturas/vencimientos" className="boton">
        {TEXTOS.franjaBoton}
      </Link>
    </section>
  );
}
