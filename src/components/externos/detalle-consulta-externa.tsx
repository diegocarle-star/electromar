"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { enviarMensajeDesdeExternoAccion } from "@/app/(externo)/externo/acciones";
import {
  enviarMensajeInternoAccion,
  finalizarConsultaExternaAccion,
  reabrirConsultaExternaAccion,
} from "@/app/(portal)/consultas-externas/acciones";
import { PanelChat } from "@/components/chat/panel-chat";
import { EtiquetaEstadoExterna } from "@/components/externos/etiqueta-estado-externa";
import { MarcarLeidaExterna } from "@/components/externos/marcar-leida-externa";
import {
  mensajesExternoParaChat,
  tieneMensajesNuevos,
  type DetalleConsultaExterna,
  type LadoConsulta,
} from "@/lib/externos/estado";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";
import {
  LARGO_EXPEDIENTE_MAX,
  LARGO_MOTIVO_MAX,
  LARGO_RESUMEN_MAX,
  largo,
  validarMotivoReapertura,
  validarNombreExpediente,
  validarResumenExpediente,
} from "@/lib/externos/validaciones";
import { instanteVisible } from "@/lib/presencia/formato";

export function DetalleConsultaExternaVista({
  detalle,
  vista,
  yoId,
  esAdmin,
  basePath,
  avisoAdjunto = false,
}: {
  detalle: DetalleConsultaExterna;
  vista: LadoConsulta;
  yoId: string;
  esAdmin: boolean;
  basePath: string;
  avisoAdjunto?: boolean;
}) {
  const router = useRouter();
  const { consulta, mensajes, eventos } = detalle;

  const [modoAccion, setModoAccion] = useState<"ninguno" | "finalizar" | "reabrir">("ninguno");
  const [expediente, setExpediente] = useState("");
  const [resumen, setResumen] = useState("");
  const [motivo, setMotivo] = useState("");
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  const sinLeer = tieneMensajesNuevos({
    ultimoMensajeEn: consulta.ultimo_mensaje_en,
    ultimoMensajeDe: consulta.ultimo_mensaje_de,
    vistoEn: consulta.visto_en,
    miLado: vista,
  });

  const puedeResponder =
    consulta.estado === "abierta" && (vista === "externo" || consulta.puede_responder !== false);
  const puedeGestionarEstado = vista === "interno" && consulta.puede_responder === true;

  const abrirFinalizar = () => {
    setErrorAccion(null);
    setModoAccion((actual) => (actual === "finalizar" ? "ninguno" : "finalizar"));
  };

  const abrirReabrir = () => {
    setErrorAccion(null);
    setModoAccion((actual) => (actual === "reabrir" ? "ninguno" : "reabrir"));
  };

  const confirmarFinalizar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const rExp = validarNombreExpediente(expediente);
    if ("error" in rExp && rExp.error) {
      setErrorAccion(rExp.error);
      return;
    }
    const rRes = validarResumenExpediente(resumen);
    if ("error" in rRes && rRes.error) {
      setErrorAccion(rRes.error);
      return;
    }
    setErrorAccion(null);
    iniciar(async () => {
      const r = await finalizarConsultaExternaAccion({
        consultaId: consulta.id,
        nombreExpediente: rExp.valor ?? expediente,
        resumen: rRes.valor ?? resumen,
      });
      if (r.error) {
        setErrorAccion(r.error);
        return;
      }
      setModoAccion("ninguno");
      setExpediente("");
      setResumen("");
      router.refresh();
    });
  };

  const confirmarReabrir = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const rMotivo = validarMotivoReapertura(motivo);
    if ("error" in rMotivo && rMotivo.error) {
      setErrorAccion(rMotivo.error);
      return;
    }
    setErrorAccion(null);
    iniciar(async () => {
      const r = await reabrirConsultaExternaAccion({
        consultaId: consulta.id,
        motivo: rMotivo.valor ?? motivo,
      });
      if (r.error) {
        setErrorAccion(r.error);
        return;
      }
      setModoAccion("ninguno");
      setMotivo("");
      router.refresh();
    });
  };

  const volverTexto = vista === "externo" ? TEXTOS_EXTERNOS.volverExterno : TEXTOS_EXTERNOS.volver;

  return (
    <section aria-labelledby="titulo-consulta-externa" className="flex min-h-0 flex-1 flex-col">
      <MarcarLeidaExterna
        lado={vista}
        consultaId={consulta.id}
        ultimoMensajeEn={consulta.ultimo_mensaje_en}
        sinLeer={sinLeer}
      />

      <header className="shrink-0 border-b border-linea-suave px-4 py-3 sm:px-5">
        <div className="mensajeria-volver">
          <Link href={basePath} className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
            {volverTexto}
          </Link>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="titulo-consulta-externa" className="titulo break-words">
              #{consulta.id} · {consulta.asunto}
            </h3>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gris">
              <EtiquetaEstadoExterna estado={consulta.estado} />
              {consulta.externo_nombre && (
                <span className="rounded-chico border border-linea-suave bg-superficie-2 px-2 py-0.5 font-semibold text-oscuro">
                  {consulta.externo_nombre}
                </span>
              )}
              <span>
                {TEXTOS_EXTERNOS.abiertaPor}: <strong className="font-semibold text-tinta">{consulta.abierta_por_nombre}</strong>
              </span>
            </p>
          </div>

          {puedeGestionarEstado && (
            <div className="flex shrink-0 flex-wrap gap-2">
              {consulta.estado === "abierta" ? (
                <button type="button" onClick={abrirFinalizar} className="boton-sec min-h-10 text-sm">
                  {TEXTOS_EXTERNOS.botonFinalizar}
                </button>
              ) : (
                <button type="button" onClick={abrirReabrir} className="boton-sec min-h-10 text-sm">
                  {TEXTOS_EXTERNOS.botonReabrir}
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {(avisoAdjunto ||
        (vista === "interno" && consulta.puede_responder === false && consulta.estado === "abierta") ||
        (vista === "interno" && consulta.estado === "finalizada") ||
        modoAccion !== "ninguno" ||
        eventos.length > 0) && (
        <div className="max-h-[45%] shrink-0 space-y-2.5 overflow-y-auto border-b border-linea-suave bg-superficie-2 px-4 py-2.5 sm:px-5">
          {avisoAdjunto && (
            <p role="alert" className="aviso aviso-atencion text-sm">
              La consulta se creó, pero no se pudo adjuntar el archivo. Podés subirlo desde el chat.
            </p>
          )}

          {vista === "interno" && consulta.puede_responder === false && consulta.estado === "abierta" && (
            <p role="status" className="aviso text-sm">
              {TEXTOS_EXTERNOS.supervisorSoloLectura}
            </p>
          )}

          {vista === "interno" && consulta.estado === "finalizada" && (
            <div className="aviso aviso-ok space-y-1 text-sm">
              <p className="font-bold text-oscuro">
                {TEXTOS_EXTERNOS.bloqueExpediente}: {consulta.nombre_expediente ?? "—"}
              </p>
              {consulta.resumen && <p className="whitespace-pre-wrap text-tinta">{consulta.resumen}</p>}
              <p className="text-xs text-gris">
                {TEXTOS_EXTERNOS.cerradaPor}: {consulta.finalizada_por_nombre ?? "—"} · {instanteVisible(consulta.finalizada_en)}
              </p>
            </div>
          )}

          {puedeGestionarEstado && modoAccion === "finalizar" && (
            <form onSubmit={confirmarFinalizar} className="panel space-y-3" noValidate>
              <h4 className="text-sm font-bold text-oscuro">{TEXTOS_EXTERNOS.botonFinalizar}</h4>
              <div>
                <label htmlFor="ext-exp" className="mb-1 block text-xs font-semibold">
                  {TEXTOS_EXTERNOS.etiquetaExpediente}
                </label>
                <input
                  id="ext-exp"
                  type="text"
                  className="campo text-sm"
                  value={expediente}
                  onChange={(e) => {
                    setExpediente(e.target.value);
                    if (errorAccion) setErrorAccion(null);
                  }}
                />
                <p className="mt-1 flex justify-between text-xs text-gris">
                  <span>{TEXTOS_EXTERNOS.ayudaExpediente}</span>
                  <span>
                    {largo(expediente)}/{LARGO_EXPEDIENTE_MAX}
                  </span>
                </p>
              </div>
              <div>
                <label htmlFor="ext-resumen" className="mb-1 block text-xs font-semibold">
                  {TEXTOS_EXTERNOS.etiquetaResumen}
                </label>
                <textarea
                  id="ext-resumen"
                  rows={3}
                  className="campo text-sm"
                  value={resumen}
                  onChange={(e) => {
                    setResumen(e.target.value);
                    if (errorAccion) setErrorAccion(null);
                  }}
                />
                <p className="mt-1 flex justify-between text-xs text-gris">
                  <span>{TEXTOS_EXTERNOS.ayudaResumen}</span>
                  <span>
                    {largo(resumen)}/{LARGO_RESUMEN_MAX}
                  </span>
                </p>
              </div>
              {errorAccion && <p className="text-sm font-semibold text-error">{errorAccion}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="boton min-h-10 text-sm" disabled={guardando}>
                  {guardando ? "Guardando…" : TEXTOS_EXTERNOS.confirmarFinalizar}
                </button>
                <button
                  type="button"
                  className="boton-sec min-h-10 text-sm"
                  onClick={() => setModoAccion("ninguno")}
                  disabled={guardando}
                >
                  {TEXTOS_EXTERNOS.cancelar}
                </button>
              </div>
            </form>
          )}

          {puedeGestionarEstado && modoAccion === "reabrir" && (
            <form onSubmit={confirmarReabrir} className="panel space-y-3" noValidate>
              <h4 className="text-sm font-bold text-oscuro">{TEXTOS_EXTERNOS.botonReabrir}</h4>
              <div>
                <label htmlFor="ext-motivo" className="mb-1 block text-xs font-semibold">
                  {TEXTOS_EXTERNOS.etiquetaMotivoReapertura}
                </label>
                <textarea
                  id="ext-motivo"
                  rows={2}
                  className="campo text-sm"
                  value={motivo}
                  onChange={(e) => {
                    setMotivo(e.target.value);
                    if (errorAccion) setErrorAccion(null);
                  }}
                />
                <p className="mt-1 flex justify-between text-xs text-gris">
                  <span>{TEXTOS_EXTERNOS.ayudaMotivoReapertura}</span>
                  <span>
                    {largo(motivo)}/{LARGO_MOTIVO_MAX}
                  </span>
                </p>
              </div>
              {errorAccion && <p className="text-sm font-semibold text-error">{errorAccion}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="boton min-h-10 text-sm" disabled={guardando}>
                  {guardando ? "Reabriendo…" : TEXTOS_EXTERNOS.confirmarReabrir}
                </button>
                <button
                  type="button"
                  className="boton-sec min-h-10 text-sm"
                  onClick={() => setModoAccion("ninguno")}
                  disabled={guardando}
                >
                  {TEXTOS_EXTERNOS.cancelar}
                </button>
              </div>
            </form>
          )}

          {eventos.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold text-oscuro select-none">
                {TEXTOS_EXTERNOS.historialTitulo} ({eventos.length})
              </summary>
              <ul className="mt-2 space-y-1 text-xs text-gris">
                {eventos.map((ev) => {
                  const fecha = instanteVisible(ev.creado_en);
                  if (ev.tipo === "abierta") {
                    return (
                      <li key={ev.id}>
                        {TEXTOS_EXTERNOS.eventoAbierta} por {ev.actor_nombre} · {fecha}
                      </li>
                    );
                  }
                  if (ev.tipo === "finalizada") {
                    return (
                      <li key={ev.id}>
                        {TEXTOS_EXTERNOS.eventoFinalizada}
                        {vista === "interno" ? ` por ${ev.actor_nombre}` : ""} · {fecha}
                      </li>
                    );
                  }
                  return (
                    <li key={ev.id}>
                      {vista === "externo" ? (
                        <>
                          {TEXTOS_EXTERNOS.eventoReabiertaPorInterno} · {fecha}
                        </>
                      ) : (
                        <>
                          {TEXTOS_EXTERNOS.eventoReabierta} por {ev.actor_nombre}
                          {ev.detalle ? ` · Motivo: ${ev.detalle}` : ""} · {fecha}
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
        </div>
      )}

      <PanelChat
        mensajes={mensajesExternoParaChat(mensajes, vista, yoId)}
        conVisto={false}
        conversacion={{ tipo: "externa", id: consulta.id }}
        usuarioId={yoId}
        esAdmin={esAdmin}
        canalExternoId={vista === "externo" ? consulta.externo_id : undefined}
        enviar={
          vista === "externo"
            ? enviarMensajeDesdeExternoAccion.bind(null, consulta.id)
            : enviarMensajeInternoAccion.bind(null, consulta.id)
        }
        aviso={TEXTOS_EXTERNOS.avisoDatosSaludCorto}
        soloLectura={!puedeResponder}
        pie={
          consulta.estado === "finalizada" ? (
            <p role="status" className="aviso aviso-ok mb-2 text-sm">
              {vista === "externo"
                ? TEXTOS_EXTERNOS.finalizadaSoloLecturaExterno
                : TEXTOS_EXTERNOS.finalizadaSoloLecturaInterno}
            </p>
          ) : null
        }
      />
    </section>
  );
}
