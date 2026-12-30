"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { cargarInasistencia } from "@/app/(portal)/admin/inasistencias/acciones";
import { avisarInasistencia } from "@/app/(portal)/mi-jornada/inasistencias/acciones";
import { SelectorArchivos } from "@/components/coberturas/formularios/selector-archivos";
import { diasEntre } from "@/lib/inasistencias/dias";
import { NOMBRE_MOTIVO, TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import { MOTIVOS } from "@/lib/inasistencias/tipos";
import { LIMITES_INASISTENCIAS, validarAviso } from "@/lib/inasistencias/validar";
import { sumarDias } from "@/lib/novedades/fechas";
import { useCertificados } from "./use-certificados";

type Persona = { id: string; nombre: string };

// Formulario de aviso. Sin `personas` es el del empleado (avisa por sí mismo);
// con `personas` es el del administrador que carga por otra persona.
// Campos controlados + onSubmit (un <form action> se resetea al terminar).
export function FormAviso({
  quienSubeId,
  hoy,
  personas,
}: {
  quienSubeId: string;
  hoy: string;
  personas?: readonly Persona[];
}) {
  const router = useRouter();
  const comoAdmin = personas !== undefined;
  const base = comoAdmin ? "/admin/inasistencias" : "/mi-jornada/inasistencias";
  const [perfilId, setPerfilId] = useState("");
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(hoy);
  const [hastaTocada, setHastaTocada] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fase, setFase] = useState<"subiendo" | "enviando" | null>(null);
  const [ocupado, iniciar] = useTransition();
  const cert = useCertificados(quienSubeId);

  const cambiarDesde = (valor: string) => {
    setDesde(valor);
    // "Hasta" acompaña a "Desde" mientras nadie lo haya tocado, y nunca queda antes.
    if (!hastaTocada || (valor && hasta && hasta < valor)) setHasta(valor);
  };

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (comoAdmin && !perfilId) return setError(T.elegiPersona);
    const previo = validarAviso({ desde, hasta, motivo, comentario }, hoy);
    if (!previo.ok) return setError(previo.error);
    iniciar(async () => {
      if (cert.archivos.length > 0 && (await cert.sesionVencidaEnNavegador())) return setError(T.sesionVencida);
      setFase("subiendo");
      const subidos = await cert.subirTodo();
      if (!subidos) {
        setFase(null);
        return setError((await cert.sesionVencidaEnNavegador()) ? T.sesionVencida : T.errorSubida);
      }
      setFase("enviando");
      try {
        const datos = { desde, hasta, motivo, comentario, archivos: subidos };
        const r = comoAdmin ? await cargarInasistencia({ ...datos, perfilId }) : await avisarInasistencia(datos);
        if (r?.error) {
          setError(r.error);
          // Si la base rechazó los archivos, hay que volver a subirlos.
          if (/archivo/i.test(r.error)) cert.olvidarSubidos();
        } else router.push(r?.id ? `${base}/${r.id}` : base);
      } catch {
        setError((await cert.sesionVencidaEnNavegador()) ? T.sesionVencida : T.errorEnvio);
      } finally {
        setFase(null);
      }
    });
  };

  const largo = desde && hasta ? diasEntre(desde, hasta) + 1 : 0;
  const esOtro = motivo === "otro";

  return (
    <form onSubmit={enviar} className="panel max-w-2xl space-y-5" noValidate>
      <p className="aviso aviso-atencion">{T.privacidad}</p>

      {comoAdmin && (
        <div>
          <label htmlFor="ina-persona" className="mb-1.5 block text-sm font-semibold">
            {T.personaCarga}
          </label>
          <select id="ina-persona" className="campo min-h-11 w-full" value={perfilId} onChange={(e) => setPerfilId(e.target.value)}>
            <option value="">{T.elegiPersona}</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="ina-desde" className="mb-1.5 block text-sm font-semibold">
            {T.desde}
          </label>
          <input
            id="ina-desde"
            type="date"
            className="campo min-h-11 w-full"
            value={desde}
            min={sumarDias(hoy, -LIMITES_INASISTENCIAS.diasAtras)}
            max={sumarDias(hoy, LIMITES_INASISTENCIAS.diasAdelante)}
            onChange={(e) => cambiarDesde(e.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="ina-hasta" className="mb-1.5 block text-sm font-semibold">
            {T.hasta}
          </label>
          <input
            id="ina-hasta"
            type="date"
            className="campo min-h-11 w-full"
            value={hasta}
            min={desde || undefined}
            max={sumarDias(hoy, LIMITES_INASISTENCIAS.diasAdelante)}
            onChange={(e) => {
              setHastaTocada(true);
              setHasta(e.target.value);
            }}
            required
          />
        </div>
      </div>
      {largo > 0 && (
        <p className="-mt-2 text-sm text-gris" aria-live="polite">
          {T.dias(largo)}
        </p>
      )}

      <div>
        <label htmlFor="ina-motivo" className="mb-1.5 block text-sm font-semibold">
          {T.motivo}
        </label>
        <select id="ina-motivo" className="campo min-h-11 w-full" value={motivo} onChange={(e) => setMotivo(e.target.value)} required>
          <option value="">{T.elegiMotivo}</option>
          {MOTIVOS.map((m) => (
            <option key={m} value={m}>
              {NOMBRE_MOTIVO[m]}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="ina-comentario" className="mb-1.5 block text-sm font-semibold">
          {esOtro ? T.comentarioObligatorio : T.comentarioOpcional}
        </label>
        <textarea
          id="ina-comentario"
          rows={3}
          maxLength={LIMITES_INASISTENCIAS.comentarioMax}
          className="campo"
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          required={esOtro}
        />
      </div>

      <div className="space-y-2">
        <p className="text-sm text-gris">{T.certificadoAyuda}</p>
        <SelectorArchivos
          archivos={cert.archivos}
          error={null}
          avisos={cert.avisos}
          deshabilitado={ocupado}
          alAgregar={(f) => void cert.agregarArchivos(f)}
          alQuitar={cert.quitarArchivo}
          titulo={T.archivosTitulo}
          ayuda={T.archivosAyuda}
        />
      </div>

      <div aria-live="polite">
        {error && (
          <p role="alert" className="aviso aviso-error">
            {error}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <button type="submit" className="boton min-h-11" disabled={ocupado}>
          {fase === "subiendo" ? T.subiendo : ocupado ? T.enviando : T.enviar}
        </button>
        {ocupado ? (
          <button type="button" className="boton-sec min-h-11" disabled>
            {T.cancelar}
          </button>
        ) : (
          <Link href={base} className="boton-sec min-h-11">
            {T.cancelar}
          </Link>
        )}
      </div>
    </form>
  );
}
