"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icono } from "@/components/marco/icono";
import { TEXTOS } from "@/lib/prestadores/textos";
import type { CuitOrigen, Prestador, SedeCartilla } from "@/lib/prestadores/tipos";

type Props = {
  sede: SedeCartilla | null;
  prestadores: Prestador[];
  todasSedesMedicas: SedeCartilla[];
  puedeEditar: boolean;
  onCerrar: () => void;
  onEditar: (sede: SedeCartilla) => void;
  onAbrirPrestador: (prestador: Prestador) => void;
  onAbrirSede: (sede: SedeCartilla) => void;
};

function Dato({ etiqueta, valor, accion }: { etiqueta: string; valor: string | null; accion?: React.ReactNode }) {
  return (
    <div className="rounded-[var(--radius-medio)] border border-linea-suave bg-superficie-2 px-3.5 py-2.5">
      <dt className="text-xs font-semibold text-gris">{etiqueta}</dt>
      <dd className="mt-0.5 flex flex-wrap items-center justify-between gap-2 text-[15px] font-medium text-oscuro break-words">
        <span>{valor ?? "—"}</span>
        {accion}
      </dd>
    </div>
  );
}

function etiquetaCuitOrigen(origen: CuitOrigen | null): string | null {
  if (!origen) return null;
  return TEXTOS.cartilla.cuitOrigenEtiqueta[origen] ?? null;
}

export function FichaCartilla({
  sede,
  prestadores,
  todasSedesMedicas,
  puedeEditar,
  onCerrar,
  onEditar,
  onAbrirPrestador,
  onAbrirSede,
}: Props) {
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const [copiado, setCopiado] = useState<"cuit" | "cbu" | null>(null);

  useEffect(() => {
    const d = dialogoRef.current;
    if (!d) return;
    if (sede) {
      if (!d.open) d.showModal();
    } else if (d.open) {
      d.close();
    }
  }, [sede]);

  const prestadorVinculado = useMemo(() => {
    if (!sede) return null;
    if (sede.prestadorId) {
      const exacto = prestadores.find((p) => p.id === sede.prestadorId);
      if (exacto) return exacto;
    }
    if (sede.cuitDigitos && sede.cuitOrigen !== "red") {
      return prestadores.find((p) => p.cuitDigitos === sede.cuitDigitos) ?? null;
    }
    return null;
  }, [sede, prestadores]);

  const otrasSedes = useMemo(() => {
    if (!sede || sede.tipo !== "medica") return [];
    const rs = sede.razonSocial.trim().toLowerCase();
    return todasSedesMedicas.filter(
      (otra) => otra.id !== sede.id && otra.razonSocial.trim().toLowerCase() === rs,
    );
  }, [sede, todasSedesMedicas]);

  const serviciosAgrupados = useMemo(() => {
    if (!sede || sede.tipo !== "medica") return [];
    const grupos = new Map<string, string[]>();
    for (const sv of sede.servicios) {
      const clave = [sv.rubro ?? "General", sv.tipoServicio].filter(Boolean).join(" · ");
      const lista = grupos.get(clave) ?? [];
      if (sv.especialidad && !lista.includes(sv.especialidad)) {
        lista.push(sv.especialidad);
      }
      grupos.set(clave, lista);
    }
    return [...grupos.entries()]
      .sort(([a], [b]) => a.localeCompare(b, "es"))
      .map(([titulo, especialidades]) => ({
        titulo,
        especialidades: especialidades.sort((a, b) => a.localeCompare(b, "es")),
      }));
  }, [sede]);

  const copiar = async (valor: string, cual: "cuit" | "cbu") => {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(cual);
      setTimeout(() => setCopiado((prev) => (prev === cual ? null : prev)), 2000);
    } catch {
      // Sin permiso de portapapeles.
    }
  };

  return (
    <dialog
      ref={dialogoRef}
      className="prestador-dialogo"
      aria-labelledby="ficha-cartilla-titulo"
      onClose={() => {
        setCopiado(null);
        onCerrar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dialogoRef.current?.close();
      }}
    >
      {sede && (
        <div className="space-y-5">
          {/* Cabecera */}
          <div className="flex items-start justify-between gap-3 border-b border-linea-suave pb-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-gris">
                {sede.tipo === "medica" ? TEXTOS.pestanas.cartilla : TEXTOS.pestanas.farmacias}
              </p>
              <h3 id="ficha-cartilla-titulo" className="mt-0.5 text-xl font-semibold leading-snug text-oscuro break-words">
                {sede.razonSocial}
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {sede.tieneBienestar && (
                  <span className="inline-flex h-[24px] items-center rounded-[11px] bg-rosa px-2.5 text-xs font-semibold text-bordo">
                    Bienestar Salud
                  </span>
                )}
                {sede.tienePensando && (
                  <span className="inline-flex h-[24px] items-center rounded-[11px] bg-verde-suave px-2.5 text-xs font-semibold text-verde-texto">
                    Pensando Salud
                  </span>
                )}
                {!sede.tieneBienestar && !sede.tienePensando && (
                  <span className="inline-flex h-[24px] items-center rounded-[11px] bg-tinte-neutro px-2.5 text-xs font-semibold text-gris">
                    Sin entidad activa
                  </span>
                )}
                <span className="inline-flex h-[24px] items-center rounded-[11px] border border-linea bg-superficie px-2.5 text-xs font-semibold text-oscuro">
                  {sede.red ?? TEXTOS.sinRed}
                </span>
                {sede.origen === "manual" ? (
                  <span className="inline-flex h-[24px] items-center rounded-[11px] bg-tinte-neutro px-2.5 text-xs font-semibold text-gris">
                    {TEXTOS.nuevo.etiquetaManual}
                  </span>
                ) : sede.editadoManualmente ? (
                  <span className="inline-flex h-[24px] items-center rounded-[11px] bg-tinte-neutro px-2.5 text-xs font-semibold text-gris">
                    {TEXTOS.nuevo.etiquetaEditado}
                  </span>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              className="marco-icono-btn shrink-0"
              aria-label={TEXTOS.cerrar}
              onClick={() => dialogoRef.current?.close()}
            >
              <Icono nombre="cerrar" />
            </button>
          </div>

          {sede.observaciones && (
            <p className="aviso aviso-atencion">
              <span className="font-semibold">Observaciones:</span> {sede.observaciones}
            </p>
          )}

          {/* Datos de identificación, ubicación y contacto */}
          <section aria-labelledby="sec-cartilla-datos">
            <h4 id="sec-cartilla-datos" className="mb-2.5 text-sm font-semibold text-oscuro">
              Datos de la sede y contacto
            </h4>
            <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Dato
                etiqueta={
                  sede.cuit && sede.cuitOrigen
                    ? `CUIT · ${etiquetaCuitOrigen(sede.cuitOrigen)}`
                    : "CUIT"
                }
                valor={sede.cuit ?? TEXTOS.sinCuit}
                accion={
                  sede.cuit ? (
                    <button
                      type="button"
                      className="boton-sec h-8 min-h-8 px-2.5 text-xs"
                      onClick={() => void copiar(sede.cuit!, "cuit")}
                    >
                      {copiado === "cuit" ? TEXTOS.cuitCopiado : TEXTOS.copiarCuit}
                    </button>
                  ) : undefined
                }
              />
              <Dato etiqueta="Red" valor={sede.red ?? TEXTOS.sinRed} />
              <Dato etiqueta="Provincia" valor={sede.provincia} />
              <Dato etiqueta="Localidad" valor={sede.localidad} />
              {sede.zona && <Dato etiqueta="Zona" valor={sede.zona} />}
              <div className={sede.zona ? "sm:col-span-1" : "sm:col-span-2"}>
                <Dato etiqueta="Dirección" valor={sede.direccion} />
              </div>
              <Dato etiqueta="Teléfono 1" valor={sede.telefono1} />
              {sede.telefono2 && <Dato etiqueta="Teléfono 2 / Otros" valor={sede.telefono2} />}
              <Dato etiqueta="Planes Bienestar Salud" valor={sede.planesBienestar} />
              <Dato etiqueta="Planes Pensando Salud" valor={sede.planesPensando} />
            </dl>
          </section>

          {/* Rubros y especialidades (solo Cartilla médica) */}
          {sede.tipo === "medica" && (
            <section aria-labelledby="sec-cartilla-servicios">
              <h4 id="sec-cartilla-servicios" className="mb-2.5 text-sm font-semibold text-oscuro">
                Rubros y especialidades ({sede.servicios.length})
              </h4>
              {serviciosAgrupados.length === 0 ? (
                <p className="text-sm text-gris">No hay especialidades detalladas para esta sede.</p>
              ) : (
                <div className="space-y-2.5">
                  {serviciosAgrupados.map((g) => (
                    <div
                      key={g.titulo}
                      className="rounded-[var(--radius-medio)] border border-linea-suave bg-superficie-2 px-3.5 py-3"
                    >
                      <p className="text-xs font-semibold text-oscuro">{g.titulo}</p>
                      {g.especialidades.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {g.especialidades.map((esp) => (
                            <span
                              key={esp}
                              className="inline-flex items-center rounded-[10px] border border-linea bg-superficie px-2 py-0.5 text-xs font-medium text-tinta"
                            >
                              {esp}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Otras sedes del mismo prestador en Cartilla médica */}
          {otrasSedes.length > 0 && (
            <section aria-labelledby="sec-otras-sedes">
              <h4 id="sec-otras-sedes" className="mb-2 text-sm font-semibold text-oscuro">
                Otras sedes de {sede.razonSocial} ({otrasSedes.length})
              </h4>
              <ul className="space-y-1.5">
                {otrasSedes.map((otra) => (
                  <li key={otra.id}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-medio)] border border-linea-suave bg-superficie px-3.5 py-2 text-left text-sm hover:bg-rosa-suave"
                      onClick={() => onAbrirSede(otra)}
                    >
                      <span className="min-w-0 truncate text-oscuro">
                        {[otra.direccion, otra.localidad, otra.provincia].filter(Boolean).join(" · ") || "Sin dirección"}
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-bordo">
                        {otra.servicios.length} esp. →
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Bloque cruzado de Relevamiento administrativo */}
          <section
            aria-labelledby="sec-cruce-relevamiento"
            className="rounded-[var(--radius-grande)] border border-linea bg-rosa-suave/60 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 id="sec-cruce-relevamiento" className="text-sm font-semibold text-oscuro">
                Datos administrativos (Relevamiento)
              </h4>
              {prestadorVinculado && (
                <button
                  type="button"
                  className="enlace-accion text-xs font-semibold text-bordo hover:underline"
                  onClick={() => {
                    dialogoRef.current?.close();
                    onAbrirPrestador(prestadorVinculado);
                  }}
                >
                  Abrir ficha de Relevamiento →
                </button>
              )}
            </div>

            {prestadorVinculado ? (
              <div className="mt-3 space-y-2.5">
                <p className="text-xs text-gris">
                  Vinculado con <span className="font-semibold text-oscuro">{prestadorVinculado.nombre}</span>
                  {sede.cuitOrigen === "red" ? " (vía Red madre)" : ""}
                </p>
                <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Dato etiqueta="Código Presmed" valor={prestadorVinculado.codigoPrestador} />
                  <Dato etiqueta="Convenio" valor={prestadorVinculado.convenio} />
                  <Dato
                    etiqueta="Plazo de pago"
                    valor={prestadorVinculado.plazoPago ? `${prestadorVinculado.plazoPago} días` : null}
                  />
                  <Dato
                    etiqueta="Publica en cartilla"
                    valor={prestadorVinculado.publicaEnCartilla ? "Sí" : "No publica"}
                  />
                  <Dato etiqueta="Banco" valor={prestadorVinculado.banco} />
                  <Dato
                    etiqueta="CBU"
                    valor={prestadorVinculado.cbu}
                    accion={
                      prestadorVinculado.cbu ? (
                        <button
                          type="button"
                          className="boton-sec h-8 min-h-8 px-2.5 text-xs"
                          onClick={() => void copiar(prestadorVinculado.cbu!, "cbu")}
                        >
                          {copiado === "cbu" ? TEXTOS.cbuCopiado : TEXTOS.copiarCbu}
                        </button>
                      ) : undefined
                    }
                  />
                </dl>
                {prestadorVinculado.observaciones && (
                  <p className="text-xs font-medium text-bordo">
                    Observaciones Relevamiento: {prestadorVinculado.observaciones}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-2 text-sm text-gris">
                Sin vínculo con el Relevamiento administrativo todavía. Si corresponde, podés vincularlo al editar la sede.
              </p>
            )}
          </section>

          {/* Pie */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-linea-suave pt-4">
            <button type="button" className="boton-sec" onClick={() => dialogoRef.current?.close()}>
              {TEXTOS.cerrar}
            </button>
            {puedeEditar && (
              <button
                type="button"
                className="boton"
                onClick={() => {
                  const actual = sede;
                  dialogoRef.current?.close();
                  onEditar(actual);
                }}
              >
                {sede.tipo === "medica" ? TEXTOS.cartilla.editarSede : TEXTOS.cartilla.editarFarmacia}
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
