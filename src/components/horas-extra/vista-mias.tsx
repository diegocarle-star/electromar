"use client";

import Link from "next/link";
import { startTransition, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { crearHoraExtraAccion } from "@/app/(portal)/mi-jornada/horas-extra/acciones";
import {
  calcularFranja,
  esRetroactiva,
  formatoDuracionMin,
  formatoHoraCorta,
  ordenarMisHorasExtra,
  rangoMesActualAR,
  resumenPersonalHorasExtra,
  tieneMensajeNuevoHoraExtra,
  tipoDiaFecha,
  validarPedidoCliente,
} from "@/lib/horas-extra/calculos";
import { TEXTOS_HORAS_EXTRA } from "@/lib/horas-extra/textos";
import type { HoraExtra } from "@/lib/horas-extra/tipos";
import { fechaCorta } from "@/lib/novedades/fechas";
import { ChipCruzaMedianoche, ChipEstadoHoraExtra, ChipRetroactiva } from "./estado-chip";

export function VistaMisHorasExtra({
  lista,
  feriados,
  hoy,
}: {
  lista: HoraExtra[];
  feriados: string[];
  hoy: string;
}) {
  const router = useRouter();
  const feriadosSet = useMemo(() => new Set(feriados), [feriados]);
  const rangoMes = useMemo(() => rangoMesActualAR(hoy), [hoy]);
  const resumen = useMemo(
    () => resumenPersonalHorasExtra(lista, rangoMes.desde, rangoMes.hasta),
    [lista, rangoMes.desde, rangoMes.hasta],
  );
  const ordenadas = useMemo(() => ordenarMisHorasExtra(lista), [lista]);

  const [formAbierto, setFormAbierto] = useState(false);
  const [fecha, setFecha] = useState(hoy);
  const [horaDesde, setHoraDesde] = useState("18:00");
  const [horaHasta, setHoraHasta] = useState("20:00");
  const [tarea, setTarea] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");

  const franja = useMemo(() => calcularFranja(horaDesde, horaHasta), [horaDesde, horaHasta]);
  const retroactiva = fecha ? esRetroactiva(fecha, hoy) : false;

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setOkMsg("");
    const datos = { fecha, horaDesde, horaHasta, tarea };
    const errLocal = validarPedidoCliente(datos);
    if (errLocal) {
      setError(errLocal);
      return;
    }
    setEnviando(true);
    startTransition(async () => {
      const res = await crearHoraExtraAccion(datos);
      setEnviando(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setTarea("");
      setFormAbierto(false);
      setOkMsg("Pedido enviado. Quedó pendiente de aprobación por administración.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo">{TEXTOS_HORAS_EXTRA.tituloMias}</h2>
          <p className="bajada">{TEXTOS_HORAS_EXTRA.bajadaMias}</p>
        </div>
        <button
          type="button"
          className={formAbierto ? "boton-sec min-h-11" : "boton min-h-11"}
          onClick={() => {
            setError("");
            setFormAbierto((v) => !v);
          }}
        >
          {formAbierto ? TEXTOS_HORAS_EXTRA.ocultarFormulario : TEXTOS_HORAS_EXTRA.nuevoPedido}
        </button>
      </div>

      {okMsg && (
        <p role="status" className="aviso aviso-ok">
          {okMsg}
        </p>
      )}

      {/* Resumen del mes */}
      <section aria-label="Resumen del mes" className="grid gap-3 sm:grid-cols-3">
        <div className="panel">
          <p className="text-xs font-semibold text-gris">Horas rendidas (este mes)</p>
          <p className="mt-1 text-2xl font-bold text-oscuro tabular-nums">{formatoDuracionMin(resumen.rendidasMin)}</p>
        </div>
        <div className="panel">
          <p className="text-xs font-semibold text-gris">Aprobadas · falta rendir</p>
          <p className="mt-1 text-2xl font-bold text-bordo tabular-nums">
            {formatoDuracionMin(resumen.aprobadasSinRendirMin)}
          </p>
          {resumen.cantidadPendientesRendir > 0 && (
            <p className="mt-0.5 text-xs text-bordo">
              {resumen.cantidadPendientesRendir === 1
                ? "1 pedido pendiente de rendir"
                : `${resumen.cantidadPendientesRendir} pedidos pendientes de rendir`}
            </p>
          )}
        </div>
        <div className="panel">
          <p className="text-xs font-semibold text-gris">Pendientes de aprobación</p>
          <p className="mt-1 text-2xl font-bold text-oscuro tabular-nums">{formatoDuracionMin(resumen.pendientesMin)}</p>
          {resumen.cantidadPendientes > 0 && (
            <p className="mt-0.5 text-xs text-gris">
              {resumen.cantidadPendientes === 1 ? "1 pedido" : `${resumen.cantidadPendientes} pedidos`}
            </p>
          )}
        </div>
      </section>

      {/* Formulario de nuevo pedido */}
      {formAbierto && (
        <section aria-labelledby="titulo-form-he" className="panel">
          <h3 id="titulo-form-he" className="subtitulo">
            {TEXTOS_HORAS_EXTRA.nuevoPedido}
          </h3>
          <p className="aviso mt-3 text-sm">{TEXTOS_HORAS_EXTRA.privacidad}</p>

          <form onSubmit={enviar} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="he-fecha" className="block text-sm font-semibold text-oscuro">
                  Día
                </label>
                <input
                  id="he-fecha"
                  type="date"
                  required
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className="campo mt-1 w-full"
                />
              </div>
              <div>
                <label htmlFor="he-desde" className="block text-sm font-semibold text-oscuro">
                  Hora desde
                </label>
                <input
                  id="he-desde"
                  type="time"
                  required
                  value={horaDesde}
                  onChange={(e) => setHoraDesde(e.target.value)}
                  className="campo mt-1 w-full"
                />
              </div>
              <div>
                <label htmlFor="he-hasta" className="block text-sm font-semibold text-oscuro">
                  Hora hasta
                </label>
                <input
                  id="he-hasta"
                  type="time"
                  required
                  value={horaHasta}
                  onChange={(e) => setHoraHasta(e.target.value)}
                  className="campo mt-1 w-full"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-sm">
              {franja.valida ? (
                <span className="font-semibold text-oscuro">
                  Duración calculada: {formatoDuracionMin(franja.duracionMin)}
                  {franja.cruzaMedianoche ? " · Cruza medianoche (termina al día siguiente)" : ""}
                </span>
              ) : (
                <span className="font-semibold text-error">
                  Horario inválido (mínimo 15 minutos, máximo 16 horas).
                </span>
              )}
              {fecha && tipoDiaFecha(fecha, feriadosSet) === "finde_feriado" && (
                <span className="inline-flex h-[22px] items-center rounded-[11px] border border-borde-ok bg-verde-suave px-2 text-xs font-semibold text-verde-texto">
                  Fin de semana / Feriado
                </span>
              )}
            </div>

            {retroactiva && (
              <p role="status" className="aviso aviso-atencion text-sm">
                La fecha elegida ya pasó: se va a registrar como <strong>{TEXTOS_HORAS_EXTRA.retroactivaEtiqueta}</strong> y quedará sujeta a aprobación de administración.
              </p>
            )}

            <div>
              <label htmlFor="he-tarea" className="block text-sm font-semibold text-oscuro">
                Tarea / motivo <span className="text-bordo">*</span>
              </label>
              <textarea
                id="he-tarea"
                required
                rows={3}
                maxLength={500}
                value={tarea}
                onChange={(e) => setTarea(e.target.value)}
                placeholder="Ej.: Carga de facturación de cierre mensual"
                className="campo mt-1 h-auto w-full py-2.5"
              />
            </div>

            {error && (
              <p role="alert" className="aviso aviso-error text-sm">
                {error}
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={enviando} className="boton min-h-11">
                {enviando ? "Enviando…" : "Enviar pedido"}
              </button>
              <button
                type="button"
                className="boton-sec min-h-11"
                onClick={() => {
                  setError("");
                  setFormAbierto(false);
                }}
              >
                Cancelar
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Listado de pedidos propios */}
      <section aria-labelledby="titulo-mis-he" className="space-y-3">
        <h3 id="titulo-mis-he" className="subtitulo">
          Mis pedidos ({ordenadas.length})
        </h3>

        {ordenadas.length === 0 ? (
          <p className="panel text-sm text-gris">{TEXTOS_HORAS_EXTRA.sinPedidos}</p>
        ) : (
          <ul className="space-y-3">
            {ordenadas.map((h) => {
              const msgNuevo = tieneMensajeNuevoHoraExtra(h, "usuario");
              return (
                <li key={h.id}>
                  <Link
                    href={`/mi-jornada/horas-extra/${h.id}`}
                    className={`panel block transition-colors hover:border-borde-atencion ${
                      h.estado === "aprobada" ? "border-borde-atencion bg-rosa-suave/40" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-oscuro">
                          {fechaCorta(h.fecha)} · {formatoHoraCorta(h.horaDesde)} a {formatoHoraCorta(h.horaHasta)} (
                          {formatoDuracionMin(h.duracionMin)})
                        </p>
                        <p className="mt-1 line-clamp-2 text-sm text-tinta">{h.tarea}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <ChipEstadoHoraExtra estado={h.estado} />
                        {h.retroactiva && <ChipRetroactiva />}
                        {h.cruzaMedianoche && <ChipCruzaMedianoche />}
                        {msgNuevo && (
                          <span className="inline-flex items-center gap-1.5 rounded-[11px] bg-bordo px-2.5 py-0.5 text-xs font-semibold text-white">
                            <span className="h-2 w-2 rounded-full bg-white" aria-hidden="true" />
                            {TEXTOS_HORAS_EXTRA.mensajeNuevo}
                          </span>
                        )}
                      </div>
                    </div>
                    {h.estado === "aprobada" && (
                      <p className="mt-2 text-xs font-semibold text-bordo">
                        Aprobado: abrí el pedido para cargar qué hiciste realmente →
                      </p>
                    )}
                    {h.estado === "rechazada" && h.motivoResolucion && (
                      <p className="mt-2 text-xs text-error">Motivo: {h.motivoResolucion}</p>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
