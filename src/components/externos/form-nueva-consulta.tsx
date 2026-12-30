"use client";

import { useEffect, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  abrirConsultaDesdeExternoAccion,
  enviarMensajeDesdeExternoAccion,
} from "@/app/(externo)/externo/acciones";
import {
  abrirConsultaInternoAccion,
  enviarMensajeInternoAccion,
} from "@/app/(portal)/consultas-externas/acciones";
import { elegirArchivo, subirAdjunto, type ArchivoElegido } from "@/components/chat/subir-adjunto";
import { Icono } from "@/components/marco/icono";
import { tamanoLegible } from "@/lib/chat/adjuntos";
import type { LadoConsulta } from "@/lib/externos/estado";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";
import {
  LARGO_ASUNTO_MAX,
  LARGO_MENSAJE_MAX,
  largo,
  validarAsunto,
  validarMensajeExterno,
} from "@/lib/externos/validaciones";

export type OpcionExterno = { id: number; nombre: string };

export function FormNuevaConsulta({
  vista,
  organizaciones = [],
  basePath,
}: {
  vista: LadoConsulta;
  organizaciones?: OpcionExterno[];
  basePath: string;
}) {
  const router = useRouter();
  const [externoId, setExternoId] = useState<string>(
    organizaciones.length === 1 ? String(organizaciones[0].id) : "",
  );
  const [asunto, setAsunto] = useState("");
  const [texto, setTexto] = useState("");
  const [elegido, setElegido] = useState<ArchivoElegido | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const selectorRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const url = elegido?.vistaPrevia;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [elegido]);

  const largoAsunto = largo(asunto);
  const largoMensaje = largo(texto);

  const alElegirArchivo = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    const res = await elegirArchivo(archivo);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError(null);
    setElegido(res.elegido);
  };

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (vista === "interno" && (!externoId || Number(externoId) <= 0)) {
      setError("Elegí una organización externa válida.");
      return;
    }

    const rAsunto = validarAsunto(asunto);
    if ("error" in rAsunto && rAsunto.error) {
      setError(rAsunto.error);
      return;
    }

    const conAdjunto = elegido !== null;
    const rTexto = validarMensajeExterno(texto, conAdjunto);
    if ("error" in rTexto && rTexto.error) {
      setError(rTexto.error);
      return;
    }

    const textoInicial = rTexto.valor && rTexto.valor.length > 0 ? rTexto.valor : "Adjunto enviado:";

    setError(null);
    iniciar(async () => {
      const creada =
        vista === "externo"
          ? await abrirConsultaDesdeExternoAccion({ asunto: rAsunto.valor ?? asunto, texto: textoInicial })
          : await abrirConsultaInternoAccion({
              externoId: Number(externoId),
              asunto: rAsunto.valor ?? asunto,
              texto: textoInicial,
            });

      if (creada.error || !creada.id) {
        setError(creada.error ?? "No se pudo crear la consulta.");
        return;
      }

      let falloAdjunto = false;
      if (elegido) {
        const subido = await subirAdjunto(elegido, { tipo: "externa", id: creada.id });
        if (!subido) {
          falloAdjunto = true;
        } else {
          const rAdj =
            vista === "externo"
              ? await enviarMensajeDesdeExternoAccion(creada.id, "", subido)
              : await enviarMensajeInternoAccion(creada.id, "", subido);
          if (rAdj.error) {
            falloAdjunto = true;
          }
        }
      }

      router.push(falloAdjunto ? `${basePath}/${creada.id}?avisoAdjunto=1` : `${basePath}/${creada.id}`);
      router.refresh();
    });
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <p className="aviso aviso-atencion text-sm">{TEXTOS_EXTERNOS.avisoDatosSalud}</p>

      {vista === "interno" && (
        <div>
          <label htmlFor="ext-org" className="mb-1.5 block text-sm font-semibold">
            {TEXTOS_EXTERNOS.etiquetaExterno}
          </label>
          <select
            id="ext-org"
            className="campo max-w-sm"
            value={externoId}
            onChange={(e) => {
              setExternoId(e.target.value);
              if (error) setError(null);
            }}
          >
            <option value="">{TEXTOS_EXTERNOS.elegiExterno}</option>
            {organizaciones.map((org) => (
              <option key={org.id} value={org.id}>
                {org.nombre}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label htmlFor="ext-asunto" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS_EXTERNOS.etiquetaAsunto}
        </label>
        <input
          id="ext-asunto"
          type="text"
          className="campo max-w-2xl"
          value={asunto}
          onChange={(e) => {
            setAsunto(e.target.value);
            if (error) setError(null);
          }}
          aria-describedby="ext-asunto-ayuda"
          aria-invalid={error ? true : undefined}
        />
        <p id="ext-asunto-ayuda" className="mt-1.5 flex max-w-2xl justify-between gap-4 text-sm text-gris">
          <span>{TEXTOS_EXTERNOS.ayudaAsunto}</span>
          <span className={largoAsunto > LARGO_ASUNTO_MAX ? "font-semibold text-error" : undefined}>
            {largoAsunto}/{LARGO_ASUNTO_MAX}
          </span>
        </p>
      </div>

      <div>
        <label htmlFor="ext-mensaje" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS_EXTERNOS.etiquetaMensaje}
        </label>
        <textarea
          id="ext-mensaje"
          rows={5}
          className="campo max-w-2xl"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            if (error) setError(null);
          }}
          aria-describedby="ext-mensaje-ayuda"
        />
        <p id="ext-mensaje-ayuda" className="mt-1.5 flex max-w-2xl justify-between gap-4 text-sm text-gris">
          <span>{TEXTOS_EXTERNOS.ayudaAdjuntoNueva}</span>
          <span className={largoMensaje > LARGO_MENSAJE_MAX ? "font-semibold text-error" : undefined}>
            {largoMensaje}/{LARGO_MENSAJE_MAX}
          </span>
        </p>
      </div>

      <div>
        <input
          ref={selectorRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
          onChange={alElegirArchivo}
          className="sr-only"
          aria-label="Adjuntar archivo"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="boton-sec min-h-11"
            onClick={() => selectorRef.current?.click()}
            disabled={enviando}
          >
            <Icono nombre="clip" />
            <span>Adjuntar foto o PDF</span>
          </button>
          {elegido && (
            <div className="flex items-center gap-2 rounded-chico border border-linea-suave bg-superficie-2 px-3 py-1.5 text-sm">
              <span className="max-w-[24ch] truncate font-semibold text-oscuro">{elegido.archivo.name}</span>
              <span className="text-gris">({tamanoLegible(elegido.archivo.size)})</span>
              <button
                type="button"
                className="text-xs font-semibold text-bordo underline-offset-4 hover:underline"
                onClick={() => setElegido(null)}
                disabled={enviando}
              >
                Quitar
              </button>
            </div>
          )}
        </div>
      </div>

      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button type="submit" className="boton min-h-11" disabled={enviando}>
          {enviando ? "Enviando…" : TEXTOS_EXTERNOS.abrirConsulta}
        </button>
      </div>
    </form>
  );
}
