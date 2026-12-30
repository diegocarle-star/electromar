"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { cargarPermiso } from "@/app/(portal)/admin/inasistencias/permiso/acciones";
import { pedirPermiso } from "@/app/(portal)/mi-jornada/inasistencias/permiso/acciones";
import { SelectorArchivos } from "@/components/coberturas/formularios/selector-archivos";
import { useCertificados } from "@/components/inasistencias/use-certificados";
import { NOMBRE_MOTIVO, TEXTOS_INASISTENCIAS as TI } from "@/lib/inasistencias/textos";
import { MOTIVOS } from "@/lib/inasistencias/tipos";
import { LIMITES_INASISTENCIAS } from "@/lib/inasistencias/validar";
import { sumarDias } from "@/lib/novedades/fechas";
import { enlaceTodaLaJornada } from "@/lib/permisos-horas/formato";
import { TEXTOS_PERMISOS as T } from "@/lib/permisos-horas/textos";
import { validarPermiso } from "@/lib/permisos-horas/validar";

type Persona = { id: string; nombre: string };

// Pedido de permiso. Sin `personas` es el del empleado; con `personas`, el del
// administrador que carga por otra persona. La jornada la controla el servidor.
export function FormPermiso({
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
  const [fecha, setFecha] = useState(hoy);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [motivo, setMotivo] = useState("");
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fase, setFase] = useState<"subiendo" | "enviando" | null>(null);
  const [ocupado, iniciar] = useTransition();
  const cert = useCertificados(quienSubeId);

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (comoAdmin && !perfilId) return setError(TI.elegiPersona);
    const previo = validarPermiso({ fecha, desde, hasta, motivo, comentario }, hoy);
    if (!previo.ok) return setError(previo.error);
    iniciar(async () => {
      if (cert.archivos.length > 0 && (await cert.sesionVencidaEnNavegador())) return setError(TI.sesionVencida);
      setFase("subiendo");
      const subidos = await cert.subirTodo();
      if (!subidos) {
        setFase(null);
        return setError((await cert.sesionVencidaEnNavegador()) ? TI.sesionVencida : TI.errorSubida);
      }
      setFase("enviando");
      try {
        const datos = { fecha, desde, hasta, motivo, comentario, archivos: subidos };
        const r = comoAdmin ? await cargarPermiso({ ...datos, perfilId }) : await pedirPermiso(datos);
        if (r?.error) {
          setError(r.error);
          // Si la base rechazó los archivos, hay que volver a subirlos.
          if (/archivo/i.test(r.error)) cert.olvidarSubidos();
        } else router.push(r?.id ? `${base}/permiso/${r.id}` : base);
      } catch {
        setError((await cert.sesionVencidaEnNavegador()) ? TI.sesionVencida : TI.errorEnvio);
      } finally {
        setFase(null);
      }
    });
  };

  const esOtro = motivo === "otro";
  const enlace = enlaceTodaLaJornada(error, comoAdmin);

  return (
    <form onSubmit={enviar} className="panel max-w-2xl space-y-5" noValidate>
      <p className="aviso aviso-atencion">{T.privacidad}</p>

      {comoAdmin && (
        <div>
          <label htmlFor="perm-persona" className="mb-1.5 block text-sm font-semibold">
            {T.personaCarga}
          </label>
          <select id="perm-persona" className="campo min-h-11 w-full" value={perfilId} onChange={(e) => setPerfilId(e.target.value)}>
            <option value="">{TI.elegiPersona}</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label htmlFor="perm-dia" className="mb-1.5 block text-sm font-semibold">
          {T.dia}
        </label>
        <input
          id="perm-dia"
          type="date"
          className="campo min-h-11 w-full"
          value={fecha}
          min={sumarDias(hoy, -LIMITES_INASISTENCIAS.diasAtras)}
          max={sumarDias(hoy, LIMITES_INASISTENCIAS.diasAdelante)}
          onChange={(e) => setFecha(e.target.value)}
          required
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="perm-desde" className="mb-1.5 block text-sm font-semibold">
            {T.desde}
          </label>
          <input
            id="perm-desde"
            type="time"
            className="campo min-h-11 w-full"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="perm-hasta" className="mb-1.5 block text-sm font-semibold">
            {T.hasta}
          </label>
          <input
            id="perm-hasta"
            type="time"
            className="campo min-h-11 w-full"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            required
          />
        </div>
      </div>

      <div>
        <label htmlFor="perm-motivo" className="mb-1.5 block text-sm font-semibold">
          {TI.motivo}
        </label>
        <select id="perm-motivo" className="campo min-h-11 w-full" value={motivo} onChange={(e) => setMotivo(e.target.value)} required>
          <option value="">{TI.elegiMotivo}</option>
          {MOTIVOS.map((m) => (
            <option key={m} value={m}>
              {NOMBRE_MOTIVO[m]}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="perm-comentario" className="mb-1.5 block text-sm font-semibold">
          {esOtro ? TI.comentarioObligatorio : TI.comentarioOpcional}
        </label>
        <textarea
          id="perm-comentario"
          rows={3}
          maxLength={LIMITES_INASISTENCIAS.comentarioMax}
          className="campo"
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          required={esOtro}
        />
      </div>

      <div className="space-y-2">
        <p className="text-sm text-gris">{T.comprobanteAyuda}</p>
        <SelectorArchivos
          archivos={cert.archivos}
          error={null}
          avisos={cert.avisos}
          deshabilitado={ocupado}
          alAgregar={(f) => void cert.agregarArchivos(f)}
          alQuitar={cert.quitarArchivo}
          titulo={T.comprobanteTitulo}
          ayuda={TI.archivosAyuda}
        />
      </div>

      <div aria-live="polite">
        {error && (
          <p role="alert" className="aviso aviso-error">
            {error}
            {enlace && (
              <>
                {" "}
                <Link href={enlace.href} className="enlace-accion font-semibold underline underline-offset-4">
                  {enlace.texto}
                </Link>
              </>
            )}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <button type="submit" className="boton min-h-11" disabled={ocupado}>
          {fase === "subiendo" ? TI.subiendo : ocupado ? TI.enviando : T.enviar}
        </button>
        {ocupado ? (
          <button type="button" className="boton-sec min-h-11" disabled>
            {TI.cancelar}
          </button>
        ) : (
          <Link href={base} className="boton-sec min-h-11">
            {TI.cancelar}
          </Link>
        )}
      </div>
    </form>
  );
}
