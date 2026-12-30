"use client";

import { useRouter } from "next/navigation";

export type FiltroExternoOpcion = { id: number; nombre: string };
export type FiltroEstadoValor = "todas" | "abierta" | "finalizada";

export function FiltrosConsultasInternas({
  organizaciones,
  externoActual,
  estadoActual,
  rutaBase,
}: {
  organizaciones: FiltroExternoOpcion[];
  externoActual: string;
  estadoActual: FiltroEstadoValor;
  rutaBase: string;
}) {
  const router = useRouter();

  const navegar = (nuevoExterno: string, nuevoEstado: FiltroEstadoValor) => {
    const params = new URLSearchParams();
    if (nuevoExterno) params.set("externo", nuevoExterno);
    if (nuevoEstado !== "todas") params.set("estado", nuevoEstado);
    const qs = params.toString();
    router.push(qs ? `${rutaBase}?${qs}` : rutaBase);
  };

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-linea-suave bg-superficie-2 px-4 py-2.5">
      <label className="sr-only" htmlFor="filtro-externo-org">
        Filtrar por organización externa
      </label>
      <select
        id="filtro-externo-org"
        className="campo max-w-[14rem] py-1.5 text-sm"
        value={externoActual}
        onChange={(e) => navegar(e.target.value, estadoActual)}
      >
        <option value="">Todas las organizaciones</option>
        {organizaciones.map((org) => (
          <option key={org.id} value={String(org.id)}>
            {org.nombre}
          </option>
        ))}
      </select>

      <label className="sr-only" htmlFor="filtro-externo-estado">
        Filtrar por estado
      </label>
      <select
        id="filtro-externo-estado"
        className="campo max-w-[10rem] py-1.5 text-sm"
        value={estadoActual}
        onChange={(e) => navegar(externoActual, e.target.value as FiltroEstadoValor)}
      >
        <option value="todas">Todas</option>
        <option value="abierta">Abiertas</option>
        <option value="finalizada">Finalizadas</option>
      </select>
    </div>
  );
}
