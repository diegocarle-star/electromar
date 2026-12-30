"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AdjuntoChat, MensajeChat } from "@/lib/chat/tipos";
import { agruparPorDia, horaCorta } from "@/lib/chat/dias";
import { TEXTOS_CHAT } from "@/lib/chat/textos";
import { esImagen, tamanoLegible } from "@/lib/chat/adjuntos";
import { Icono } from "@/components/marco/icono";

// Un adjunto dentro de la burbuja (F4 de Baltazar). Se pide por /adjuntos/<id>
// (con la sesión; img-src 'self'). Las fotos se ven en miniatura y se abren
// grandes en otra pestaña; los PDF son un "chip" que abre el archivo.
function Adjunto({ adjunto, propio, pendiente }: { adjunto: AdjuntoChat; propio: boolean; pendiente: boolean }) {
  const chip = `mb-1.5 flex max-w-full items-center gap-2 rounded-chico px-2.5 py-2 text-sm font-semibold ${
    propio ? "bg-white/10 text-white" : "bg-superficie-2 text-tinta"
  }`;
  if (pendiente || !adjunto.id) {
    return (
      <span className={chip}>
        <Icono nombre="clip" className="h-4 w-4 shrink-0" />
        <span className="truncate">{adjunto.nombre}</span>
      </span>
    );
  }
  const href = `/adjuntos/${adjunto.id}`;
  if (esImagen(adjunto.mime)) {
    return (
      <a href={href} target="_blank" rel="noopener" className="mb-1.5 block w-fit" aria-label={TEXTOS_CHAT.verAdjunto(adjunto.nombre)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- el archivo es privado y se pide con la sesión: no pasa por el optimizador */}
        <img src={href} alt={adjunto.nombre} loading="lazy" className="max-h-60 max-w-full rounded-chico object-contain" />
      </a>
    );
  }
  return (
    <a href={href} target="_blank" rel="noopener" className={`${chip} underline-offset-4 hover:underline`}>
      <Icono nombre="recibo" className="h-4 w-4 shrink-0" />
      <span className="truncate">{adjunto.nombre}</span>
      <span className={`shrink-0 text-xs font-normal ${propio ? "text-gris-claro" : "text-gris"}`}>{tamanoLegible(adjunto.bytes)}</span>
      <span className="sr-only"> (se abre en otra pestaña)</span>
    </a>
  );
}

const CERCA_DEL_FINAL_PX = 80; // a menos de esto del final se considera "al día"

// Con movimiento reducido, sin scroll animado.
function bajarAlFinal(el: HTMLElement | null, suave: boolean) {
  if (!el) return;
  const sinMovimiento = matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollTo({ top: el.scrollHeight, behavior: suave && !sinMovimiento ? "smooth" : "auto" });
}

// Los mensajes de una conversación, con separadores por día y mensajes
// seguidos pegados. Tiene su propio scroll: arranca abajo y baja solo cuando
// llega un mensaje nuevo (si la persona subió a releer, no la mueve: avisa).
// Todo es texto plano: React lo escapa solo y los saltos de línea se respetan
// con CSS (nada de HTML).
export function Conversacion({ mensajes, conVisto }: { mensajes: MensajeChat[]; conVisto: boolean }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const alFinal = useRef(true);
  const ultimoVisto = useRef<MensajeChat["id"] | null | undefined>(undefined);
  const interior = useRef<HTMLDivElement>(null);
  const [hayNuevos, setHayNuevos] = useState(false);

  const grupos = useMemo(() => agruparPorDia(mensajes, new Date()), [mensajes]);
  const ultimo = mensajes[mensajes.length - 1];

  // Al abrir: abajo. Al llegar un mensaje: abajo si ya estaba abajo o si lo
  // escribí yo; si no, se avisa con un botón.
  useLayoutEffect(() => {
    const idUltimo = ultimo?.id ?? null;
    if (ultimoVisto.current === undefined) {
      ultimoVisto.current = idUltimo;
      bajarAlFinal(contenedor.current, false);
      return;
    }
    if (idUltimo === ultimoVisto.current) return;
    ultimoVisto.current = idUltimo;
    if (alFinal.current || ultimo?.propio) bajarAlFinal(contenedor.current, true);
    else setHayNuevos(true);
  }, [ultimo]);

  // Si algo crece abajo (un "Visto", un mensaje, un cambio de alto de la
  // caja) y la persona estaba al final, se queda pegada al final.
  useEffect(() => {
    const el = contenedor.current;
    const dentro = interior.current;
    if (!el || !dentro) return;
    const observador = new ResizeObserver(() => {
      if (alFinal.current) el.scrollTop = el.scrollHeight;
    });
    observador.observe(dentro);
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  const alScrollear = () => {
    const el = contenedor.current;
    if (!el) return;
    alFinal.current = el.scrollHeight - el.scrollTop - el.clientHeight <= CERCA_DEL_FINAL_PX;
    if (alFinal.current) setHayNuevos(false);
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={contenedor}
        onScroll={alScrollear}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label={TEXTOS_CHAT.mensajes}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5"
      >
        <div ref={interior} className="flex min-h-full flex-col justify-end">
          {grupos.map((grupo) => (
            <section key={grupo.clave} aria-label={grupo.rotulo}>
              <p className="my-3 text-center">
                <span className="inline-block rounded-full bg-tinte-neutro px-3 py-1 text-xs font-semibold text-gris">
                  {grupo.rotulo}
                </span>
              </p>
              <ol>
                {grupo.mensajes.map((m) => {
                  const esElUltimo = m === grupo.mensajes[grupo.mensajes.length - 1] && grupo === grupos[grupos.length - 1];
                  return (
                    <li
                      key={m.id}
                      className={`flex flex-col ${m.propio ? "items-end" : "items-start"} ${m.seguido ? "mt-1" : "mt-4 first:mt-0"}`}
                    >
                      <div
                        className={`max-w-[88%] min-w-0 rounded-medio px-4 py-2.5 sm:max-w-[75%] ${
                          m.propio
                            ? "rounded-br-sm bg-oscuro text-white"
                            : "rounded-bl-sm border border-linea bg-superficie text-tinta"
                        } ${m.pendiente ? "opacity-70" : ""}`}
                      >
                        <span className="sr-only">
                          {m.autor ?? TEXTOS_CHAT.vos}, {horaCorta(m.creadoEn)}:{" "}
                        </span>
                        {m.autor && !m.seguido && (
                          <p className={`mb-1 text-sm font-semibold ${m.propio ? "text-gris-claro" : "text-oscuro"}`}>{m.autor}</p>
                        )}
                        {m.adjunto && <Adjunto adjunto={m.adjunto} propio={m.propio} pendiente={Boolean(m.pendiente)} />}
                        {/* Un mensaje con solo el archivo guarda "📎 <nombre>": no se repite. */}
                        {!(m.adjunto && (m.texto === `📎 ${m.adjunto.nombre}` || m.texto === "")) && (
                          <p className="leading-relaxed break-words whitespace-pre-wrap">{m.texto}</p>
                        )}
                        <p className={`mt-1 text-xs ${m.propio ? "text-gris-claro" : "text-gris"}`}>
                          {m.pendiente ? (
                            m.subiendo ? TEXTOS_CHAT.subiendo : TEXTOS_CHAT.enviando
                          ) : (
                            <time dateTime={m.creadoEn}>{horaCorta(m.creadoEn)}</time>
                          )}
                        </p>
                      </div>
                      {esElUltimo && conVisto && !m.pendiente && (
                        <p className="mt-1 pr-1 text-xs font-semibold text-gris">{TEXTOS_CHAT.visto}</p>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      </div>
      {hayNuevos && (
        <button
          type="button"
          onClick={() => bajarAlFinal(contenedor.current, true)}
          className="boton-sec absolute bottom-3 left-1/2 min-h-11 -translate-x-1/2 shadow-flota"
        >
          {TEXTOS_CHAT.hayNuevos} ↓
        </button>
      )}
    </div>
  );
}
