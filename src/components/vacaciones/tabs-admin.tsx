import Link from "next/link";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";

const APARTADOS = [
  { clave: "pendientes", href: "/admin/vacaciones", texto: T.pendientes },
  { clave: "personas", href: "/admin/vacaciones/personas", texto: T.personas },
  { clave: "historial", href: "/admin/vacaciones/historial", texto: T.historial },
  { clave: "nueva", href: "/admin/vacaciones/nueva", texto: T.cargarPorOtro },
] as const;

export function TabsVacaciones({ activa }: { activa: (typeof APARTADOS)[number]["clave"] }) {
  return (
    <nav aria-label={T.apartados} className="flex flex-wrap gap-2">
      {APARTADOS.map((a) => (
        <Link
          key={a.clave}
          href={a.href}
          aria-current={activa === a.clave ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-chico border px-4 py-2 text-sm transition-colors ${
            activa === a.clave
              ? "border-borde-ok bg-verde-suave font-semibold text-verde-texto"
              : "border-linea bg-superficie font-medium text-oscuro hover:bg-rosa-suave"
          }`}
        >
          {a.texto}
        </Link>
      ))}
    </nav>
  );
}
