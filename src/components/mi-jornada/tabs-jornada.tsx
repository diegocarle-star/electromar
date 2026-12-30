import Link from "next/link";
import { TEXTOS_INASISTENCIAS } from "@/lib/inasistencias/textos";
import { TEXTOS_HORAS_EXTRA } from "@/lib/horas-extra/textos";
import { TEXTOS_VACACIONES } from "@/lib/vacaciones/textos";

// Pestañas de Mi jornada. "Mi presencia" solo se muestra si la persona tiene
// Presencia activa (horario asignado); "Horas extra", "Inasistencias" y "Vacaciones"
// las ven todos.
export function TabsJornada({
  activa,
  conPresencia,
}: {
  activa: "presencia" | "horas-extra" | "inasistencias" | "vacaciones";
  conPresencia: boolean;
}) {
  const clase = (esActiva: boolean) =>
    `inline-flex min-h-11 items-center rounded-chico border px-4 py-2 text-sm transition-colors ${
      esActiva
        ? "border-borde-ok bg-verde-suave font-semibold text-verde-texto"
        : "border-linea bg-superficie font-medium text-oscuro hover:bg-rosa-suave"
    }`;
  const actual = (nombre: typeof activa) => (activa === nombre ? ("page" as const) : undefined);

  return (
    <nav aria-label="Apartados de Mi jornada" className="mb-5 flex flex-wrap gap-2">
      {conPresencia && (
        <Link href="/mi-jornada" className={clase(activa === "presencia")} aria-current={actual("presencia")}>
          {TEXTOS_HORAS_EXTRA.tabPresencia}
        </Link>
      )}
      <Link href="/mi-jornada/horas-extra" className={clase(activa === "horas-extra")} aria-current={actual("horas-extra")}>
        {TEXTOS_HORAS_EXTRA.tabHorasExtra}
      </Link>
      <Link href="/mi-jornada/inasistencias" className={clase(activa === "inasistencias")} aria-current={actual("inasistencias")}>
        {TEXTOS_INASISTENCIAS.tab}
      </Link>
      <Link href="/mi-jornada/vacaciones" className={clase(activa === "vacaciones")} aria-current={actual("vacaciones")}>
        {TEXTOS_VACACIONES.tab}
      </Link>
    </nav>
  );
}
