"use client";

import { useEffect, useRef, useState } from "react";
import { buscarAlfaBetaAccion } from "@/app/(portal)/coberturas/vademecum/acciones";
import type { ProductoAlfaBeta } from "@/lib/coberturas/alfabeta-tipos";

const ars = (n: number | null) =>
  n === null ? "Sin precio" : n.toLocaleString("es-AR", { style: "currency", currency: "ARS" });

export function BuscadorAlfaBeta({
  etiqueta = "Buscar en Alfa Beta",
  placeholder = "Droga genérica, marca comercial o troquel…",
  id = "buscar-alfabeta",
  soloActivos = true,
  textoBotonElegir = "Usar",
  compacto = false,
  alElegir,
}: {
  etiqueta?: string;
  placeholder?: string;
  id?: string;
  soloActivos?: boolean;
  textoBotonElegir?: string;
  compacto?: boolean;
  alElegir: (producto: ProductoAlfaBeta) => void;
}) {
  const [consulta, setConsulta] = useState("");
  const [resultados, setResultados] = useState<ProductoAlfaBeta[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const ticketRef = useRef(0);

  useEffect(() => {
    const q = consulta.trim();
    if (q.length < 2) return;

    const ticket = ++ticketRef.current;
    const timer = window.setTimeout(async () => {
      setCargando(true);
      setError(null);
      const r = await buscarAlfaBetaAccion(q, soloActivos, compacto ? 8 : 20);
      if (ticketRef.current !== ticket) return;
      setCargando(false);
      if (!r.ok) {
        setError(r.error);
        setResultados([]);
        return;
      }
      setResultados(r.productos);
      setAbierto(true);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [consulta, soloActivos, compacto]);

  const cambiarConsulta = (valor: string) => {
    setConsulta(valor);
    if (valor.trim().length < 2) {
      ticketRef.current++;
      setResultados([]);
      setCargando(false);
      setError(null);
      setAbierto(false);
    } else {
      setAbierto(true);
    }
  };

  const elegir = (p: ProductoAlfaBeta) => {
    alElegir(p);
    if (compacto) {
      setConsulta("");
      setResultados([]);
      setAbierto(false);
    }
  };

  return (
    <div className="space-y-2">
      <div>
        <label htmlFor={id} className={compacto ? "mb-1 block text-xs font-semibold text-oscuro" : "mb-1.5 block text-sm font-semibold"}>
          {etiqueta}
        </label>
        <div className="flex gap-2">
          <input
            id={id}
            type="search"
            className={compacto ? "campo text-sm" : "campo"}
            placeholder={placeholder}
            value={consulta}
            autoComplete="off"
            onChange={(e) => cambiarConsulta(e.target.value)}
          />
          {consulta && (
            <button
              type="button"
              className="boton-sec chico shrink-0"
              onClick={() => {
                ticketRef.current++;
                setConsulta("");
                setResultados([]);
                setError(null);
                setAbierto(false);
              }}
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {cargando && <p className="text-xs text-gris">Buscando en Alfa Beta…</p>}
      {error && <p className="text-xs font-semibold text-error">{error}</p>}

      {abierto && !cargando && consulta.trim().length >= 2 && resultados.length === 0 && !error && (
        <p className="text-xs text-gris">Sin coincidencias en Alfa Beta.</p>
      )}

      {abierto && resultados.length > 0 && (
        <ul className="max-h-80 divide-y divide-linea-suave overflow-y-auto rounded-[var(--radius-medio)] border border-linea-suave bg-white">
          {resultados.map((p) => {
            const droga = p.drogasTexto || p.monodrogaTexto;
            return (
              <li key={p.nroRegistro} className="flex flex-wrap items-start justify-between gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-oscuro">{p.nombreComercial}</span>
                    {p.presentacion && <span className="text-xs text-gris">{p.presentacion}</span>}
                    {p.heladera && (
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-800">
                        Heladera
                      </span>
                    )}
                    {!p.activo && (
                      <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-semibold text-gris">
                        Baja
                      </span>
                    )}
                  </div>
                  {droga && (
                    <p className="text-xs text-tinta">
                      <span className="font-semibold">Droga:</span> {droga}
                      {p.forma ? ` · ${p.forma}` : ""}
                    </p>
                  )}
                  <p className="text-xs text-gris">
                    {p.laboratorio ?? "Sin laboratorio"}
                    {p.troquel ? ` · Troquel ${p.troquel}` : ""}
                    {` · Reg. ${p.nroRegistro}`}
                    {` · ${ars(p.precioSugerido)}`}
                  </p>
                </div>
                <button
                  type="button"
                  className="boton-sec chico shrink-0"
                  onClick={() => elegir(p)}
                >
                  {textoBotonElegir}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
