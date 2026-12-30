"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { crearAviso } from "@/app/(portal)/avisos-directos/acciones";
import { SelectorArchivos } from "@/components/coberturas/formularios/selector-archivos";
import { MAX_ARCHIVOS_AVISO } from "@/lib/avisos-directos/archivos";
import { campoConError, errorTrasEditar } from "@/lib/avisos-directos/pantalla";
import {
  AYUDA_TIPO,
  BOTON_ENVIAR,
  EJEMPLO_DETALLE,
  NOMBRE_TEMA,
  NOMBRE_TIPO,
  TEXTOS_AVISOS_DIRECTOS as T,
} from "@/lib/avisos-directos/textos";
import { TEMAS_AVISO, TIPOS_AVISO, type Destinatario, type TipoAviso } from "@/lib/avisos-directos/tipos";
import { LIMITES_AVISOS_DIRECTOS, validarAvisoNuevo } from "@/lib/avisos-directos/validar";
import { CLASE_TIPO, IconoTipo } from "./tipo-aviso";
import { useArchivos } from "./use-archivos";
import { useEnvio } from "./use-envio";

const ETIQUETA = "mb-1.5 block text-sm font-semibold";
const ID_CAMPO = { destinatario: "avd-para", tipo: "avd-tipo", tema: "avd-tema", titulo: "avd-titulo", detalle: "avd-detalle" } as const;

function enfocarCampo(error: string | null) {
  const campo = campoConError(error);
  if (campo && campo !== "motivo" && campo !== "respuesta") document.getElementById(ID_CAMPO[campo])?.focus();
}

// Aviso nuevo. Lo escrito vive solo en el estado de la pantalla (datos de salud:
// nada en el navegador ni en la URL). Campos controlados + onSubmit.
export function FormAviso({
  tipoInicial,
  quienSubeId,
  destinatarios,
  pregunta,
  alCambiar,
  alCancelar,
  alEnviado,
}: {
  tipoInicial: TipoAviso | "";
  quienSubeId: string;
  destinatarios: readonly Destinatario[];
  pregunta: ReactNode; // reemplaza a los botones mientras se confirma el descarte
  alCambiar: (estado: { escrito: boolean; ocupado: boolean }) => void;
  alCancelar: () => void;
  alEnviado: (id: number | undefined, tipo: TipoAviso) => void;
}) {
  const unico = destinatarios.length === 1 ? destinatarios[0] : null;
  const [destinatario, setDestinatario] = useState(unico?.id ?? "");
  const [tipo, setTipo] = useState<TipoAviso | "">(tipoInicial);
  const [tema, setTema] = useState("");
  const [titulo, setTitulo] = useState("");
  const [detalle, setDetalle] = useState("");
  const archivos = useArchivos(quienSubeId, MAX_ARCHIVOS_AVISO, T.topeArchivosAviso);
  const { error, setError, ocupado, enviar } = useEnvio();
  const trabado = ocupado; // mientras tanto, los campos quedan en solo lectura
  const escrito = titulo.trim() !== "" || detalle.trim() !== "" || archivos.cantidad > 0;
  const para = unico?.id ?? destinatario;
  const campo = campoConError(error);
  const marcado = (c: keyof typeof ID_CAMPO) =>
    campo === c ? ({ "aria-invalid": true, "aria-describedby": "avd-error" } as const) : {};

  // Sacar el error no mueve el foco: el efecto de abajo no enfoca nada con null.
  const corregir = (c: keyof typeof ID_CAMPO) => setError(errorTrasEditar(error, c));

  // El error que devuelve el servidor también lleva el foco a su campo.
  useEffect(() => enfocarCampo(error), [error]);

  useEffect(() => {
    alCambiar({ escrito, ocupado });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia lo que se informa
  }, [escrito, ocupado]);

  // Se enfoca acá además del efecto: repetir el mismo error no lo vuelve a disparar.
  const fallar = (mensaje: string) => {
    setError(mensaje);
    enfocarCampo(mensaje);
  };

  const alEnviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (trabado || archivos.preparando) return;
    const datos = { destinatario: para, tipo, tema, titulo, detalle };
    if (!para) return fallar(T.elegiPersona);
    const previo = validarAvisoNuevo(datos, quienSubeId);
    if (!previo.ok) return fallar(previo.error);
    const elegido = previo.datos.tipo;
    enviar(
      () => archivos.subirY((subidos) => crearAviso({ ...datos, archivos: subidos })),
      (r) => elegido && alEnviado(r.id, elegido),
    );
  };

  return (
    <form onSubmit={alEnviar} className="avd-form" noValidate>
      <div className="avd-form-campos">
        <fieldset role="radiogroup" aria-labelledby="avd-tipo-rotulo" {...marcado("tipo")}>
          <legend id="avd-tipo-rotulo" className={ETIQUETA}>
            {T.tipo}
          </legend>
          <div className="grid gap-2">
            {TIPOS_AVISO.map((t, i) => (
              <label key={t} className={`avd-opcion ${CLASE_TIPO[t]}`}>
                <input id={i === 0 ? ID_CAMPO.tipo : undefined} type="radio" name="avd-tipo" value={t} checked={tipo === t} aria-disabled={trabado} onChange={() => { if (trabado) return; setTipo(t); corregir("tipo"); }} required />
                <IconoTipo tipo={t} />
                <span>
                  <span className="block text-[14.5px] font-semibold text-oscuro">{NOMBRE_TIPO[t]}</span>
                  <span className="block text-[13px] leading-snug">{AYUDA_TIPO[t]}</span>
                </span>
                <span className="avd-opcion-marca" aria-hidden="true" />
              </label>
            ))}
          </div>
        </fieldset>

        {unico ? (
          <p>
            <span className={ETIQUETA}>{T.para}</span>
            {unico.nombre}
          </p>
        ) : (
          <div>
            <label htmlFor="avd-para" className={ETIQUETA}>
              {T.para}
            </label>
            <select id="avd-para" className="campo min-h-11 w-full" value={para} aria-disabled={trabado} onChange={(e) => { if (trabado) return; setDestinatario(e.target.value); corregir("destinatario"); }} required {...marcado("destinatario")}>
              <option value="">{T.elegiPersona}</option>
              {destinatarios.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nombre}
                </option>
              ))}
            </select>
          </div>
        )}

        <fieldset role="radiogroup" aria-labelledby="avd-tema-rotulo" {...marcado("tema")}>
          <legend id="avd-tema-rotulo" className={ETIQUETA}>
            {T.tema}
          </legend>
          <div className="flex flex-wrap gap-2">
            {TEMAS_AVISO.map((t, i) => (
              <label key={t} className="avd-tema">
                <input id={i === 0 ? ID_CAMPO.tema : undefined} type="radio" name="avd-tema" value={t} checked={tema === t} aria-disabled={trabado} onChange={() => { if (trabado) return; setTema(t); corregir("tema"); }} required />
                {NOMBRE_TEMA[t]}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="avd-titulo" className={ETIQUETA}>
            {T.tituloCampo}
          </label>
          <input
            id="avd-titulo"
            className="campo min-h-11 w-full"
            maxLength={LIMITES_AVISOS_DIRECTOS.tituloMax}
            value={titulo}
            readOnly={trabado}
            onChange={(e) => { setTitulo(e.target.value); corregir("titulo"); }}
            {...marcado("titulo")}
            autoComplete="off"
            required
          />
        </div>

        <div>
          <label htmlFor="avd-detalle" className={ETIQUETA}>
            {T.detalle}
          </label>
          <textarea
            id="avd-detalle"
            rows={6}
            placeholder={tipo ? EJEMPLO_DETALLE[tipo] : undefined}
            className="campo"
            maxLength={LIMITES_AVISOS_DIRECTOS.detalleMax}
            value={detalle}
            readOnly={trabado}
            onChange={(e) => { setDetalle(e.target.value); corregir("detalle"); }}
            {...marcado("detalle")}
            required
          />
        </div>

        <div className="space-y-2">
          <SelectorArchivos
            archivos={archivos.paraElegir}
            error={null}
            avisos={archivos.avisos}
            deshabilitado={trabado}
            alAgregar={archivos.agregar}
            alQuitar={archivos.quitar}
            titulo={T.archivos}
            ayuda={T.ayudaArchivosAviso}
          />
          {archivos.preparando && (
            <p role="status" className="text-sm text-gris">
              {T.preparando}
            </p>
          )}
        </div>

        <p className="aviso aviso-atencion">{T.confidencial}</p>
      </div>

      <div className="avd-form-pie">
        <div aria-live="polite" className="empty:hidden">
          {error && (
            <p id="avd-error" role="alert" className="aviso aviso-error">
              {error}
            </p>
          )}
        </div>
        {pregunta || (
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="boton min-h-11 aria-disabled:opacity-55" aria-disabled={trabado || archivos.preparando}>
              {trabado ? T.enviando : tipo ? BOTON_ENVIAR[tipo] : T.enviar}
            </button>
            <button type="button" className="boton-sec min-h-11 aria-disabled:opacity-55" aria-disabled={trabado} onClick={alCancelar}>
              {T.cancelar}
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
