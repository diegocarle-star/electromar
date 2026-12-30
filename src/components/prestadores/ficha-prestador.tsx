"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icono } from "@/components/marco/icono";
import { TEXTOS } from "@/lib/prestadores/textos";
import type { Prestador, SedeCartilla } from "@/lib/prestadores/tipos";

type Props = {
  prestador: Prestador | null;
  sedesCartilla: SedeCartilla[];
  puedeEditar: boolean;
  onCerrar: () => void;
  onEditar: (prestador: Prestador) => void;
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

function esBaja(obs: string | null): boolean {
  return Boolean(obs && /\bbaja\b/i.test(obs));
}

export function FichaPrestador({
  prestador,
  sedesCartilla,
  puedeEditar,
  onCerrar,
  onEditar,
  onAbrirSede,
}: Props) {
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const [copiado, setCopiado] = useState<"cuit" | "cbu" | null>(null);

  const sedesVinculadas = useMemo(() => {
    if (!prestador) return [];
    return sedesCartilla.filter(
      (s) =>
        s.prestadorId === prestador.id ||
        (Boolean(prestador.cuitDigitos) && s.cuitDigitos === prestador.cuitDigitos && s.cuitOrigen !== "red"),
    );
  }, [prestador, sedesCartilla]);

  useEffect(() => {
    const d = dialogoRef.current;
    if (!d) return;
    if (prestador) {
      if (!d.open) d.showModal();
    } else if (d.open) {
      d.close();
    }
  }, [prestador]);

  const copiar = async (valor: string, cual: "cuit" | "cbu") => {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(cual);
      setTimeout(() => setCopiado((prev) => (prev === cual ? null : prev)), 2000);
    } catch {
      // Sin permiso de portapapeles: no bloquea nada.
    }
  };

  const correosPorArea: { etiqueta: string; valor: string | null }[] = prestador
    ? [
        { etiqueta: "Convenios", valor: prestador.mailConvenios },
        { etiqueta: "Facturación", valor: prestador.mailFacturacion },
        { etiqueta: "Pagos", valor: prestador.mailPagos },
        { etiqueta: "Autorizaciones", valor: prestador.mailAutorizaciones },
        { etiqueta: "Internación / Admisión", valor: prestador.mailInternacion },
      ]
    : [];

  const cantCorreos =
    correosPorArea.filter((c) => Boolean(c.valor)).length + (prestador?.mails ? 1 : 0);

  return (
    <dialog
      ref={dialogoRef}
      className="prestador-dialogo"
      aria-labelledby="ficha-prestador-titulo"
      onClose={() => {
        setCopiado(null);
        onCerrar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dialogoRef.current?.close();
      }}
    >
      {prestador && (
        <div className="space-y-5">
          {/* Cabecera */}
          <div className="flex items-start justify-between gap-3 border-b border-linea-suave pb-4">
            <div className="min-w-0">
              <h3 id="ficha-prestador-titulo" className="text-xl font-semibold leading-snug text-oscuro break-words">
                {prestador.nombre}
              </h3>
              {prestador.razonSocial && prestador.razonSocial.toLowerCase() !== prestador.nombre.toLowerCase() && (
                <p className="mt-1 text-sm text-gris break-words">{prestador.razonSocial}</p>
              )}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {prestador.tieneBienestar && (
                  <span className="inline-flex h-[24px] items-center rounded-[11px] bg-rosa px-2.5 text-xs font-semibold text-bordo">
                    Bienestar Salud
                  </span>
                )}
                {prestador.tienePensando && (
                  <span className="inline-flex h-[24px] items-center rounded-[11px] bg-verde-suave px-2.5 text-xs font-semibold text-verde-texto">
                    Pensando Salud
                  </span>
                )}
                {!prestador.tieneBienestar && !prestador.tienePensando && (
                  <span className="inline-flex h-[24px] items-center rounded-[11px] bg-tinte-neutro px-2.5 text-xs font-semibold text-gris">
                    Sin entidad activa
                  </span>
                )}
                <span className="inline-flex h-[24px] items-center rounded-[11px] border border-linea bg-superficie px-2.5 text-xs font-semibold text-oscuro">
                  {prestador.red ?? TEXTOS.sinRed}
                </span>
                {!prestador.publicaEnCartilla && (
                  <span className="inline-flex h-[24px] items-center rounded-[11px] bg-tinte-neutro px-2.5 text-xs font-semibold text-bordo">
                    {TEXTOS.noPublicaBadge}
                  </span>
                )}
                {prestador.origen === "manual" ? (
                  <span className="inline-flex h-[24px] items-center rounded-[11px] bg-tinte-neutro px-2.5 text-xs font-semibold text-gris">
                    {TEXTOS.nuevo.etiquetaManual}
                  </span>
                ) : prestador.editadoManualmente ? (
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

          {/* Observaciones destacadas si existen */}
          {prestador.observaciones && (
            <p className={esBaja(prestador.observaciones) ? "aviso aviso-error" : "aviso aviso-atencion"}>
              <span className="font-semibold">Observaciones:</span> {prestador.observaciones}
            </p>
          )}

          {/* Datos personales, bancarios y operativos */}
          <section aria-labelledby="sec-identificacion">
            <h4 id="sec-identificacion" className="mb-2.5 text-sm font-semibold text-oscuro">
              Datos personales, bancarios y operativos
            </h4>
            <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Dato
                etiqueta="CUIT"
                valor={prestador.cuit ?? TEXTOS.sinCuit}
                accion={
                  prestador.cuit ? (
                    <button
                      type="button"
                      className="boton-sec h-8 min-h-8 px-2.5 text-xs"
                      onClick={() => void copiar(prestador.cuit!, "cuit")}
                    >
                      {copiado === "cuit" ? TEXTOS.cuitCopiado : TEXTOS.copiarCuit}
                    </button>
                  ) : undefined
                }
              />
              <Dato etiqueta="Código de prestador (Presmed)" valor={prestador.codigoPrestador} />
              <Dato etiqueta="Convenio" valor={prestador.convenio} />
              <Dato etiqueta="Usuario Presmed" valor={prestador.usuarioPresmed} />
              <Dato etiqueta="Plazo de pago" valor={prestador.plazoPago ? `${prestador.plazoPago} días` : null} />
              <Dato etiqueta="Red" valor={prestador.red ?? TEXTOS.sinRed} />
              <Dato etiqueta="Publica en cartilla" valor={prestador.publicaEnCartilla ? "Sí" : "No publica"} />
              <Dato etiqueta="Banco" valor={prestador.banco} />
              <Dato
                etiqueta="CBU"
                valor={prestador.cbu}
                accion={
                  prestador.cbu ? (
                    <button
                      type="button"
                      className="boton-sec h-8 min-h-8 px-2.5 text-xs"
                      onClick={() => void copiar(prestador.cbu!, "cbu")}
                    >
                      {copiado === "cbu" ? TEXTOS.cbuCopiado : TEXTOS.copiarCbu}
                    </button>
                  ) : undefined
                }
              />
            </dl>
          </section>

          {/* Desplegable de Correos de contacto por área */}
          <section aria-labelledby="sec-correos">
            <details className="rounded-[var(--radius-medio)] border border-linea-suave bg-superficie px-4 py-3">
              <summary id="sec-correos" className="flex cursor-pointer items-center justify-between gap-2 text-sm font-semibold text-oscuro">
                <span>Correos de contacto</span>
                <span className="text-xs font-medium text-bordo">
                  {cantCorreos === 0
                    ? "Sin correos cargados"
                    : cantCorreos === 1
                      ? "1 cargado"
                      : `${cantCorreos} cargados`}
                </span>
              </summary>
              <dl className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {correosPorArea.map((c) => (
                  <Dato key={c.etiqueta} etiqueta={c.etiqueta} valor={c.valor} />
                ))}
                {prestador.mails && (
                  <div className="sm:col-span-2">
                    <Dato etiqueta="Correos generales (importados)" valor={prestador.mails} />
                  </div>
                )}
              </dl>
            </details>
          </section>

          {/* Planes y entidades */}
          <section aria-labelledby="sec-planes">
            <h4 id="sec-planes" className="mb-2.5 text-sm font-semibold text-oscuro">
              Cobertura y planes
            </h4>
            <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Dato etiqueta="Bienestar Salud" valor={prestador.bienestarSalud} />
              <Dato etiqueta="Pensando Salud" valor={prestador.pensandoSalud} />
              {prestador.planesTexto && (
                <div className="sm:col-span-2">
                  <Dato etiqueta="Planes informados en red" valor={prestador.planesTexto} />
                </div>
              )}
            </dl>
          </section>

          {/* Ubicación y teléfonos */}
          <section aria-labelledby="sec-ubicacion">
            <h4 id="sec-ubicacion" className="mb-2.5 text-sm font-semibold text-oscuro">
              Ubicación y teléfonos
            </h4>
            <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Dato etiqueta="Provincia" valor={prestador.provincia} />
              <Dato etiqueta="Zona" valor={prestador.zona} />
              {prestador.localidad && <Dato etiqueta="Localidad" valor={prestador.localidad} />}
              {prestador.distrito && <Dato etiqueta="Distrito" valor={prestador.distrito} />}
              {prestador.direccion && (
                <div className="sm:col-span-2">
                  <Dato etiqueta="Dirección" valor={prestador.direccion} />
                </div>
              )}
              {prestador.telefonos && (
                <div className="sm:col-span-2">
                  <Dato etiqueta="Teléfonos" valor={prestador.telefonos} />
                </div>
              )}
            </dl>
          </section>

          {/* Presencia cruzada en Cartilla médica y Farmacias */}
          <section
            aria-labelledby="sec-presencia-cartilla"
            className="rounded-[var(--radius-grande)] border border-linea bg-rosa-suave/60 p-4"
          >
            <h4 id="sec-presencia-cartilla" className="text-sm font-semibold text-oscuro">
              Presencia en Cartilla médica y Farmacias ({sedesVinculadas.length})
            </h4>
            {sedesVinculadas.length === 0 ? (
              <p className="mt-1.5 text-sm text-gris">
                {prestador.publicaEnCartilla
                  ? "Todavía no hay sedes vinculadas a este prestador en la Cartilla."
                  : "Este prestador está marcado como que no publica en la Cartilla."}
              </p>
            ) : (
              <ul className="mt-2.5 space-y-1.5">
                {sedesVinculadas.slice(0, 8).map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-medio)] border border-linea-suave bg-superficie px-3.5 py-2 text-left text-sm hover:bg-rosa-suave"
                      onClick={() => {
                        dialogoRef.current?.close();
                        onAbrirSede(s);
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-oscuro">{s.razonSocial}</span>
                        <span className="block truncate text-xs text-gris">
                          {s.tipo === "medica" ? "Cartilla médica" : "Farmacia"}
                          {s.localidad ? ` · ${s.localidad}` : ""}
                          {s.direccion ? ` · ${s.direccion}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-bordo">
                        {s.tipo === "medica" ? `${s.servicios.length} esp. →` : "Ver →"}
                      </span>
                    </button>
                  </li>
                ))}
                {sedesVinculadas.length > 8 && (
                  <li className="text-xs text-gris">
                    … y {sedesVinculadas.length - 8} sedes más en Cartilla.
                  </li>
                )}
              </ul>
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
                  const actual = prestador;
                  dialogoRef.current?.close();
                  onEditar(actual);
                }}
              >
                Editar datos y observaciones
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
