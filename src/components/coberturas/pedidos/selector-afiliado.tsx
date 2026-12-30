"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { EtiquetaEstado } from "@/components/coberturas/etiqueta-estado";
import { AvisosYMedicacion } from "@/components/coberturas/pedidos/avisos-y-medicacion";
import type { AfiliadoParaPedido, MedicacionHabitualPedido } from "@/lib/coberturas-pedidos";
import { textoEnteEntidad } from "@/lib/coberturas/ente-entidad";
import { formatoDni } from "@/lib/coberturas/formato";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { NOMBRE_CIRCUITO, TEXTOS } from "@/lib/coberturas/textos";

const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function SelectorAfiliado({
  afiliados,
  seleccionadoId,
  alSeleccionar,
  alUsarMedicacion,
}: {
  afiliados: AfiliadoParaPedido[];
  seleccionadoId: number | null;
  alSeleccionar: (afiliado: AfiliadoParaPedido) => void;
  alUsarMedicacion: (linea: MedicacionHabitualPedido) => void;
}) {
  const [busqueda, setBusqueda] = useState("");
  const [verInactivos, setVerInactivos] = useState(false);

  const elegido = useMemo(
    () => afiliados.find((a) => a.id === seleccionadoId) ?? null,
    [afiliados, seleccionadoId],
  );

  const opciones = useMemo(() => {
    const q = sinTildes(busqueda.trim());
    const dig = q.replace(/[.\s]/g, "");
    return afiliados.filter((a) => {
      if (a.id === seleccionadoId) return true;
      if (!verInactivos && !a.activo) return false;
      if (q === "") return true;
      if (/^\d+$/.test(dig) && a.dni?.includes(dig)) return true;
      return sinTildes(a.nombre).includes(q);
    });
  }, [afiliados, busqueda, verInactivos, seleccionadoId]);

  return (
    <div className="panel space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="ped-af-buscar" className="mb-1.5 block text-sm font-semibold">
            {TEXTOS_PEDIDOS.buscarAfiliado}
          </label>
          <input
            id="ped-af-buscar"
            type="search"
            className="campo"
            autoComplete="off"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
          <label className="mt-2 flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-oscuro"
              checked={verInactivos}
              onChange={(e) => setVerInactivos(e.target.checked)}
            />
            {TEXTOS_PEDIDOS.incluirDadosDeBaja}
          </label>
        </div>

        <div>
          <label htmlFor="ped-af-select" className="mb-1.5 block text-sm font-semibold">
            {TEXTOS_PEDIDOS.seleccionarAfiliado}
          </label>
          <select
            id="ped-af-select"
            className="campo"
            value={seleccionadoId ?? ""}
            onChange={(e) => {
              const af = afiliados.find((x) => x.id === Number(e.target.value));
              if (af) alSeleccionar(af);
            }}
          >
            <option value="">Elegí un afiliado…</option>
            {opciones.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
                {a.dni ? ` · DNI ${formatoDni(a.dni)}` : ""}
                {textoEnteEntidad(a.ente, a.entidad) ? ` · ${textoEnteEntidad(a.ente, a.entidad)}` : ""}
                {!a.activo ? ` (${TEXTOS_PEDIDOS.afiliadoDeBaja})` : ""}
              </option>
            ))}
          </select>
          {opciones.length === 0 && (
            <p className="mt-1 text-xs text-gris">{TEXTOS_PEDIDOS.sinAfiliadosCoinciden}</p>
          )}
        </div>
      </div>

      {elegido && (
        <div className="space-y-3 border-t border-linea-suave pt-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-oscuro">{elegido.nombre}</span>
              <EtiquetaEstado estado={elegido.cronicidadEstado} />
              <span className="text-gris">
                {elegido.dni ? `DNI ${formatoDni(elegido.dni)}` : TEXTOS.dniOculto}
                {textoEnteEntidad(elegido.ente, elegido.entidad) ? ` · ${textoEnteEntidad(elegido.ente, elegido.entidad)}` : ""}
                {` · Circuito ${NOMBRE_CIRCUITO[elegido.circuito]}`}
              </span>
              {!elegido.activo && <span className="text-xs font-semibold text-error">{TEXTOS_PEDIDOS.afiliadoDeBaja}</span>}
            </div>
            <Link
              href={`/coberturas/afiliados/${elegido.id}/editar?volver=${encodeURIComponent(`/coberturas/pedidos/nuevo?afiliado=${elegido.id}`)}`}
              className="boton-sec chico"
            >
              {TEXTOS_PEDIDOS.editarAfiliado}
            </Link>
          </div>

          <AvisosYMedicacion afiliado={elegido} alUsarMedicacion={alUsarMedicacion} />
        </div>
      )}
    </div>
  );
}
