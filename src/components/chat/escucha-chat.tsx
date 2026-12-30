"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icono } from "@/components/marco/icono";
import { AvisoSesionVencida } from "@/components/sesion/aviso-sesion-vencida";
import { useRefrescoSeguro } from "@/components/sesion/use-refresco-seguro";
import type { TipoChat } from "@/lib/chat/tipos";
import { chatEstaAbierto, registrarChatAbierto, suscribirTimbre } from "@/lib/chat/timbre";
import {
  debeSonarAviso,
  debeSonarAvisoHoraExtra,
  esHoraExtraNueva,
  esHoraExtraResuelta,
  esTareaNueva,
  rutaDeHoraExtraAdmin,
  rutaDeHoraExtraMias,
  rutaDeTareaNueva,
} from "@/lib/tareas/aviso";
import { estaSonidoSilenciado, prepararDesbloqueoSonido, reproducirSonidoTareaNueva } from "@/lib/tareas/sonido";
import { TEXTOS } from "@/lib/tareas/textos";

const GRACIA_MS = 4_000; // cuánto se espera a que el canal conecte antes de usar el respaldo
const RESPALDO_MS = 5_000; // sin canal: se vuelve a pedir la pantalla cada tanto
const RETARDO_AVISOS_MS = 1_000; // varios avisos seguidos se juntan en un solo refresco
const DURACION_CARTEL_MS = 8_000; // cuánto queda visible el cartel de tarea nueva

// Escucha el "timbre" de Realtime (ver lib/chat/timbre.ts) y vuelve a pedir la
// pantalla al servidor con router.refresh(), que no borra lo que la persona
// está escribiendo. Antes mira la sesión (use-refresco-seguro.ts): si venció, no
// refresca (iría al login y se perdería lo escrito) y muestra un cartel.
// Sirve para dos casos:
//
// - Con `conversacion`: es el chat abierto. Refresca enseguida si el aviso es de
//   esta conversación. Si el canal no llega a SUBSCRIBED en unos segundos, o se
//   cae, refresca cada 5 s mientras la pestaña se ve, y al volver a la pestaña.
// - Sin `conversacion`: va en el layout del portal. Con cualquier aviso refresca
//   (con ~1 s de espera) para que la campana y las insignias se actualicen solas.
//   Si llega una tarea nueva, además dispara el sonido (salvo si está silenciado)
//   y muestra un cartel accesible con el enlace a la tarea.
export function EscuchaChat({
  usuarioId,
  esAdmin,
  conversacion,
  canalExternoId,
}: {
  usuarioId: string;
  esAdmin: boolean;
  conversacion?: { tipo: TipoChat; id: number };
  canalExternoId?: number;
}) {
  const refrescar = useRefrescoSeguro();
  const tipo = conversacion?.tipo;
  const id = conversacion?.id;
  const [avisoFlotante, setAvisoFlotante] = useState<{ titulo: string; enlace: string; href: string } | null>(null);
  const cierreAvisoRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function cerrarAviso() {
    clearTimeout(cierreAvisoRef.current);
    setAvisoFlotante(null);
  }

  useEffect(() => {
    const enChat = tipo !== undefined && id !== undefined;

    let conectado = false;
    let huboConexion = false;
    let perdida = false;
    let graciaVencida = false;
    let respaldo: ReturnType<typeof setInterval> | undefined;
    let espera: ReturnType<typeof setTimeout> | undefined;

    const siSeVe = () => {
      if (document.visibilityState === "visible") refrescar();
    };
    // El respaldo corre solo si no hay canal y ya pasó el tiempo de gracia
    // (o el canal estuvo conectado y se cayó).
    const ajustarRespaldo = () => {
      const necesario = enChat && !conectado && (graciaVencida || huboConexion);
      if (necesario && !respaldo) respaldo = setInterval(siSeVe, RESPALDO_MS);
      if (!necesario && respaldo) {
        clearInterval(respaldo);
        respaldo = undefined;
      }
    };

    const soltarChat = enChat ? registrarChatAbierto(tipo, id) : undefined;
    const soltarSonido = !enChat && canalExternoId === undefined ? prepararDesbloqueoSonido() : undefined;
    const gracia = enChat
      ? setTimeout(() => {
          graciaVencida = true;
          ajustarRespaldo();
        }, GRACIA_MS)
      : undefined;
    if (enChat) document.addEventListener("visibilitychange", siSeVe);

    const dejarDeEscuchar = suscribirTimbre(
      usuarioId,
      esAdmin,
      {
        alAviso: (aviso) => {
          if (enChat) {
            if (aviso.tipo === tipo && aviso.id === id) refrescar();
            return;
          }
          if (canalExternoId !== undefined) {
            if (aviso.tipo === "externa" && !chatEstaAbierto(aviso)) {
              clearTimeout(espera);
              espera = setTimeout(refrescar, RETARDO_AVISOS_MS);
            }
            return;
          }
          if (esTareaNueva(aviso)) {
          if (debeSonarAviso(aviso, estaSonidoSilenciado())) {
            reproducirSonidoTareaNueva();
          }
          setAvisoFlotante({
            titulo: TEXTOS.avisoTareaNueva,
            enlace: TEXTOS.verTareaNueva,
            href: rutaDeTareaNueva(aviso.id),
          });
          clearTimeout(cierreAvisoRef.current);
          cierreAvisoRef.current = setTimeout(() => setAvisoFlotante(null), DURACION_CARTEL_MS);
          clearTimeout(espera);
          espera = setTimeout(refrescar, RETARDO_AVISOS_MS);
          return;
        }
        if ((esAdmin && esHoraExtraNueva(aviso)) || esHoraExtraResuelta(aviso)) {
          if (debeSonarAvisoHoraExtra(aviso, esAdmin, estaSonidoSilenciado())) {
            reproducirSonidoTareaNueva();
          }
          setAvisoFlotante(
            esHoraExtraNueva(aviso)
              ? {
                  titulo: "Nuevo pedido de horas extra",
                  enlace: "Ver pedido",
                  href: rutaDeHoraExtraAdmin(aviso.id),
                }
              : {
                  titulo: "Actualización en tus horas extra",
                  enlace: "Ver detalle",
                  href: rutaDeHoraExtraMias(aviso.id),
                },
          );
          clearTimeout(cierreAvisoRef.current);
          cierreAvisoRef.current = setTimeout(() => setAvisoFlotante(null), DURACION_CARTEL_MS);
          clearTimeout(espera);
          espera = setTimeout(refrescar, RETARDO_AVISOS_MS);
          return;
        }
        if (chatEstaAbierto(aviso)) return;
        clearTimeout(espera);
        espera = setTimeout(refrescar, RETARDO_AVISOS_MS);
      },
      alEstado: (c) => {
        // Si el canal volvió después de caerse, pudo haber mensajes en el medio.
        if (c && perdida && enChat) {
          perdida = false;
          refrescar();
        }
        if (!c && huboConexion) perdida = true;
        if (c) huboConexion = true;
        conectado = c;
        ajustarRespaldo();
      },
    }, canalExternoId);

    return () => {
      dejarDeEscuchar();
      soltarChat?.();
      soltarSonido?.();
      clearTimeout(gracia);
      clearTimeout(espera);
      clearTimeout(cierreAvisoRef.current);
      clearInterval(respaldo);
      if (enChat) document.removeEventListener("visibilitychange", siSeVe);
    };
  }, [refrescar, usuarioId, esAdmin, tipo, id, canalExternoId]);

  if (conversacion !== undefined) return null;

  return (
    <>
      <AvisoSesionVencida />
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed right-4 bottom-4 left-4 z-50 sm:left-auto sm:w-full sm:max-w-sm"
      >
        {avisoFlotante !== null && (
          <div className="pointer-events-auto entrada flex items-center gap-3 rounded-[var(--radius-grande)] border border-borde-atencion bg-superficie px-4 py-3 shadow-[var(--shadow-flota)]">
            <span
              className="grid h-10 w-10 flex-none place-items-center rounded-full bg-rosa text-bordo"
              aria-hidden="true"
            >
              <Icono nombre="tarea" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-oscuro">{avisoFlotante.titulo}</p>
              <Link
                href={avisoFlotante.href}
                onClick={cerrarAviso}
                className="enlace-accion mt-0.5 text-sm font-semibold text-bordo underline-offset-4 hover:underline"
              >
                {avisoFlotante.enlace}
              </Link>
            </div>
            <button
              type="button"
              onClick={cerrarAviso}
              aria-label={TEXTOS.cerrarAvisoTareaNueva}
              className="marco-icono-btn"
            >
              <Icono nombre="cerrar" />
            </button>
          </div>
        )}
      </div>
    </>
  );
}
