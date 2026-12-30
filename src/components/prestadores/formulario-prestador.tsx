"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icono } from "@/components/marco/icono";
import {
  crearPrestador,
  editarPrestador,
  eliminarPrestador,
  type EntradaPrestador,
} from "@/app/(portal)/herramientas/prestadores/acciones";
import { avisoCbu } from "@/lib/prestadores/abm";
import { TEXTOS } from "@/lib/prestadores/textos";
import type { Prestador } from "@/lib/prestadores/tipos";

const T = TEXTOS.nuevo;

type Props = {
  abierto: boolean;
  prestador: Prestador | null; // null = alta nueva; con valor = edición
  sugerencias: {
    redes: string[];
    provincias: string[];
    zonas: string[];
    plazos: string[];
  };
  onCerrar: () => void;
  onGuardado: (mensaje: string) => void;
};

type Campos = Required<EntradaPrestador>;

const VACIO: Campos = {
  nombre: "",
  razonSocial: "",
  cuit: "",
  bienestarSalud: "",
  pensandoSalud: "",
  planesTexto: "",
  red: "",
  zona: "",
  localidad: "",
  provincia: "",
  direccion: "",
  distrito: "",
  codigoPrestador: "",
  convenio: "",
  usuarioPresmed: "",
  plazoPago: "",
  telefonos: "",
  mails: "",
  mailConvenios: "",
  mailFacturacion: "",
  mailPagos: "",
  mailAutorizaciones: "",
  mailInternacion: "",
  banco: "",
  cbu: "",
  ultimoAumento: "",
  contratoPensando: "",
  ambasFirmas: "",
  cartaAdhesion: "",
  normasBs: "",
  normasPs: "",
  observaciones: "",
  publicaEnCartilla: true,
};

function desdePrestador(p: Prestador | null): Campos {
  if (!p) return VACIO;
  return {
    nombre: p.nombre ?? "",
    razonSocial: p.razonSocial ?? "",
    cuit: p.cuit ?? "",
    bienestarSalud: p.bienestarSalud ?? "",
    pensandoSalud: p.pensandoSalud ?? "",
    planesTexto: p.planesTexto ?? "",
    red: p.red ?? "",
    zona: p.zona ?? "",
    localidad: p.localidad ?? "",
    provincia: p.provincia ?? "",
    direccion: p.direccion ?? "",
    distrito: p.distrito ?? "",
    codigoPrestador: p.codigoPrestador ?? "",
    convenio: p.convenio ?? "",
    usuarioPresmed: p.usuarioPresmed ?? "",
    plazoPago: p.plazoPago ?? "",
    telefonos: p.telefonos ?? "",
    mails: p.mails ?? "",
    mailConvenios: p.mailConvenios ?? "",
    mailFacturacion: p.mailFacturacion ?? "",
    mailPagos: p.mailPagos ?? "",
    mailAutorizaciones: p.mailAutorizaciones ?? "",
    mailInternacion: p.mailInternacion ?? "",
    banco: p.banco ?? "",
    cbu: p.cbu ?? "",
    ultimoAumento: p.ultimoAumento ?? "",
    contratoPensando: p.contratoPensando ?? "",
    ambasFirmas: p.ambasFirmas ?? "",
    cartaAdhesion: p.cartaAdhesion ?? "",
    normasBs: p.normasBs ?? "",
    normasPs: p.normasPs ?? "",
    observaciones: p.observaciones ?? "",
    publicaEnCartilla: p.publicaEnCartilla ?? true,
  };
}

function tieneCorreosContacto(p: Prestador | null): boolean {
  if (!p) return false;
  return Boolean(
    p.mailConvenios ||
      p.mailFacturacion ||
      p.mailPagos ||
      p.mailAutorizaciones ||
      p.mailInternacion ||
      p.mails,
  );
}

export function FormularioPrestador({ abierto, prestador, sugerencias, onCerrar, onGuardado }: Props) {
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [campos, setCampos] = useState<Campos>(() => desdePrestador(prestador));
  const [error, setError] = useState("");
  const [confirmandoBaja, setConfirmandoBaja] = useState(false);
  const [enviando, iniciar] = useTransition();

  const editando = Boolean(prestador);

  useEffect(() => {
    const d = dialogoRef.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  const set = <K extends keyof Campos>(clave: K, valor: Campos[K]) => {
    setCampos((prev) => ({ ...prev, [clave]: valor }));
  };

  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    if (!campos.nombre.trim()) {
      setError(T.errorNombre);
      return;
    }

    iniciar(async () => {
      const resp = prestador ? await editarPrestador(prestador.id, campos) : await crearPrestador(campos);
      if (!resp.ok) {
        setError(resp.error);
        return;
      }
      router.refresh();
      onGuardado(prestador ? T.exitoEditar : T.exito);
      dialogoRef.current?.close();
    });
  };

  const borrar = () => {
    if (!prestador) return;
    setError("");
    iniciar(async () => {
      const resp = await eliminarPrestador(prestador.id);
      if (!resp.ok) {
        setError(resp.error);
        return;
      }
      router.refresh();
      onGuardado("Prestador eliminado del listado.");
      dialogoRef.current?.close();
    });
  };

  return (
    <dialog
      ref={dialogoRef}
      className="prestador-dialogo"
      aria-labelledby="form-prestador-titulo"
      onClose={() => {
        setError("");
        setConfirmandoBaja(false);
        onCerrar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !enviando) dialogoRef.current?.close();
      }}
    >
      <form onSubmit={enviar} className="space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-linea-suave pb-4">
          <div>
            <h3 id="form-prestador-titulo" className="text-lg font-semibold text-oscuro">
              {editando ? T.tituloEditar : T.titulo}
            </h3>
            <p className="mt-1 text-sm text-gris">{editando ? T.bajadaEditar : T.bajada}</p>
          </div>
          <button
            type="button"
            className="marco-icono-btn shrink-0"
            aria-label={TEXTOS.cerrar}
            disabled={enviando}
            onClick={() => dialogoRef.current?.close()}
          >
            <Icono nombre="cerrar" />
          </button>
        </div>

        {error && (
          <p role="alert" className="aviso aviso-error">
            {error}
          </p>
        )}

        {/* 1. Datos principales */}
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-oscuro">Datos principales</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="fp-nombre" className="mb-1 block text-xs font-semibold text-gris">
                Nombre del prestador *
              </label>
              <input
                id="fp-nombre"
                type="text"
                required
                maxLength={200}
                className="campo"
                value={campos.nombre}
                onChange={(e) => set("nombre", e.target.value)}
                placeholder="Ej.: Clínica Modelo S.A."
              />
            </div>

            <div>
              <label htmlFor="fp-razon" className="mb-1 block text-xs font-semibold text-gris">
                Razón social
              </label>
              <input
                id="fp-razon"
                type="text"
                maxLength={200}
                className="campo"
                value={campos.razonSocial}
                onChange={(e) => set("razonSocial", e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="fp-cuit" className="mb-1 block text-xs font-semibold text-gris">
                CUIT (opcional)
              </label>
              <input
                id="fp-cuit"
                type="text"
                maxLength={30}
                className="campo"
                value={campos.cuit}
                onChange={(e) => set("cuit", e.target.value)}
                placeholder="30-12345678-9"
              />
            </div>

            <div>
              <label htmlFor="fp-red" className="mb-1 block text-xs font-semibold text-gris">
                Red (vacío = Directo)
              </label>
              <input
                id="fp-red"
                type="text"
                list="fp-lista-redes"
                maxLength={120}
                className="campo"
                value={campos.red}
                onChange={(e) => set("red", e.target.value)}
                placeholder="Ej.: FECLIBA, ACLINOR, BASA…"
              />
              <datalist id="fp-lista-redes">
                {sugerencias.redes.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="fp-plazo" className="mb-1 block text-xs font-semibold text-gris">
                Plazo de pago (días)
              </label>
              <input
                id="fp-plazo"
                type="text"
                list="fp-lista-plazos"
                maxLength={60}
                className="campo"
                value={campos.plazoPago}
                onChange={(e) => set("plazoPago", e.target.value)}
                placeholder="Ej.: 30, 45, 60"
              />
              <datalist id="fp-lista-plazos">
                {sugerencias.plazos.map((pl) => (
                  <option key={pl} value={pl} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="fp-banco" className="mb-1 block text-xs font-semibold text-gris">
                Banco
              </label>
              <input
                id="fp-banco"
                type="text"
                maxLength={120}
                className="campo"
                value={campos.banco}
                onChange={(e) => set("banco", e.target.value)}
                placeholder="Ej.: Banco Galicia, Banco Nación…"
              />
            </div>

            <div>
              <label htmlFor="fp-cbu" className="mb-1 block text-xs font-semibold text-gris">
                CBU
              </label>
              <input
                id="fp-cbu"
                type="text"
                maxLength={40}
                className="campo"
                value={campos.cbu}
                onChange={(e) => set("cbu", e.target.value)}
                placeholder="22 dígitos"
              />
              {avisoCbu(campos.cbu) && (
                <p className="mt-1 text-xs font-medium text-bordo">{avisoCbu(campos.cbu)}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-medio)] border border-linea-suave bg-superficie-2 px-3.5 py-2.5 text-sm font-medium text-oscuro">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--color-bordo)]"
                  checked={campos.publicaEnCartilla}
                  onChange={(e) => set("publicaEnCartilla", e.target.checked)}
                />
                <span>
                  {TEXTOS.publicaLabel}
                  <span className="block text-xs font-normal text-gris">
                    Desmarcalo para asociaciones o convenios internos que no aparecen en la cartilla pública.
                  </span>
                </span>
              </label>
            </div>
          </div>
        </fieldset>

        {/* 2. Entidades y planes */}
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-oscuro">Cobertura por entidad</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fp-bs" className="mb-1 block text-xs font-semibold text-gris">
                Bienestar Salud (planes o NO)
              </label>
              <input
                id="fp-bs"
                type="text"
                maxLength={100}
                className="campo"
                value={campos.bienestarSalud}
                onChange={(e) => set("bienestarSalud", e.target.value)}
                placeholder="Ej.: EC -MT-RG, EC-RG o NO"
              />
            </div>

            <div>
              <label htmlFor="fp-ps" className="mb-1 block text-xs font-semibold text-gris">
                Pensando Salud (planes o NO)
              </label>
              <input
                id="fp-ps"
                type="text"
                maxLength={100}
                className="campo"
                value={campos.pensandoSalud}
                onChange={(e) => set("pensandoSalud", e.target.value)}
                placeholder="Ej.: PS100-PS200-PS300 o NO"
              />
            </div>

            {Boolean(prestador?.planesTexto) && (
              <div className="sm:col-span-2">
                <label htmlFor="fp-planes-red" className="mb-1 block text-xs font-semibold text-gris">
                  Planes informados en red
                </label>
                <input
                  id="fp-planes-red"
                  type="text"
                  maxLength={200}
                  className="campo"
                  value={campos.planesTexto}
                  onChange={(e) => set("planesTexto", e.target.value)}
                />
              </div>
            )}
          </div>
        </fieldset>

        {/* 3. Datos operativos Presmed */}
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-oscuro">Datos operativos (Presmed)</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="fp-codigo" className="mb-1 block text-xs font-semibold text-gris">
                Código de prestador
              </label>
              <input
                id="fp-codigo"
                type="text"
                maxLength={40}
                className="campo"
                value={campos.codigoPrestador}
                onChange={(e) => set("codigoPrestador", e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="fp-convenio" className="mb-1 block text-xs font-semibold text-gris">
                Convenio
              </label>
              <input
                id="fp-convenio"
                type="text"
                maxLength={80}
                className="campo"
                value={campos.convenio}
                onChange={(e) => set("convenio", e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="fp-usuario" className="mb-1 block text-xs font-semibold text-gris">
                Usuario Presmed
              </label>
              <input
                id="fp-usuario"
                type="text"
                maxLength={80}
                className="campo"
                value={campos.usuarioPresmed}
                onChange={(e) => set("usuarioPresmed", e.target.value)}
              />
            </div>
          </div>
        </fieldset>

        {/* 4. Ubicación y contacto */}
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-oscuro">Ubicación y contacto</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fp-provincia" className="mb-1 block text-xs font-semibold text-gris">
                Provincia
              </label>
              <input
                id="fp-provincia"
                type="text"
                list="fp-lista-provincias"
                maxLength={100}
                className="campo"
                value={campos.provincia}
                onChange={(e) => set("provincia", e.target.value)}
                placeholder="Ej.: Buenos Aires, Córdoba, CABA…"
              />
              <datalist id="fp-lista-provincias">
                {sugerencias.provincias.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="fp-zona" className="mb-1 block text-xs font-semibold text-gris">
                Zona
              </label>
              <input
                id="fp-zona"
                type="text"
                list="fp-lista-zonas"
                maxLength={100}
                className="campo"
                value={campos.zona}
                onChange={(e) => set("zona", e.target.value)}
                placeholder="Ej.: GBA NORTE, CABA, INTERIOR…"
              />
              <datalist id="fp-lista-zonas">
                {sugerencias.zonas.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="fp-localidad" className="mb-1 block text-xs font-semibold text-gris">
                Localidad
              </label>
              <input
                id="fp-localidad"
                type="text"
                maxLength={120}
                className="campo"
                value={campos.localidad}
                onChange={(e) => set("localidad", e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="fp-direccion" className="mb-1 block text-xs font-semibold text-gris">
                Dirección
              </label>
              <input
                id="fp-direccion"
                type="text"
                maxLength={200}
                className="campo"
                value={campos.direccion}
                onChange={(e) => set("direccion", e.target.value)}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="fp-telefonos" className="mb-1 block text-xs font-semibold text-gris">
                Teléfonos
              </label>
              <input
                id="fp-telefonos"
                type="text"
                maxLength={150}
                className="campo"
                value={campos.telefonos}
                onChange={(e) => set("telefonos", e.target.value)}
              />
            </div>
          </div>
        </fieldset>

        {/* 4b. Desplegable de Correos de contacto por área */}
        <details
          open={tieneCorreosContacto(prestador)}
          className="rounded-[var(--radius-medio)] border border-linea-suave bg-superficie-2 px-4 py-3"
        >
          <summary className="cursor-pointer text-sm font-semibold text-oscuro">
            Correos de contacto (Convenios, Facturación, Pagos, Autorizaciones, Internación/Admisión)
          </summary>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fp-mail-convenios" className="mb-1 block text-xs font-semibold text-gris">
                Convenios
              </label>
              <input
                id="fp-mail-convenios"
                type="text"
                maxLength={200}
                className="campo"
                value={campos.mailConvenios}
                onChange={(e) => set("mailConvenios", e.target.value)}
                placeholder="convenios@…"
              />
            </div>
            <div>
              <label htmlFor="fp-mail-facturacion" className="mb-1 block text-xs font-semibold text-gris">
                Facturación
              </label>
              <input
                id="fp-mail-facturacion"
                type="text"
                maxLength={200}
                className="campo"
                value={campos.mailFacturacion}
                onChange={(e) => set("mailFacturacion", e.target.value)}
                placeholder="facturacion@…"
              />
            </div>
            <div>
              <label htmlFor="fp-mail-pagos" className="mb-1 block text-xs font-semibold text-gris">
                Pagos
              </label>
              <input
                id="fp-mail-pagos"
                type="text"
                maxLength={200}
                className="campo"
                value={campos.mailPagos}
                onChange={(e) => set("mailPagos", e.target.value)}
                placeholder="pagos@…"
              />
            </div>
            <div>
              <label htmlFor="fp-mail-autorizaciones" className="mb-1 block text-xs font-semibold text-gris">
                Autorizaciones
              </label>
              <input
                id="fp-mail-autorizaciones"
                type="text"
                maxLength={200}
                className="campo"
                value={campos.mailAutorizaciones}
                onChange={(e) => set("mailAutorizaciones", e.target.value)}
                placeholder="autorizaciones@…"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="fp-mail-internacion" className="mb-1 block text-xs font-semibold text-gris">
                Internación / Admisión
              </label>
              <input
                id="fp-mail-internacion"
                type="text"
                maxLength={200}
                className="campo"
                value={campos.mailInternacion}
                onChange={(e) => set("mailInternacion", e.target.value)}
                placeholder="internacion@…"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="fp-mails" className="mb-1 block text-xs font-semibold text-gris">
                Correos generales (importados / otros)
              </label>
              <input
                id="fp-mails"
                type="text"
                maxLength={500}
                className="campo"
                value={campos.mails}
                onChange={(e) => set("mails", e.target.value)}
              />
            </div>
          </div>
        </details>

        {/* 5. Observaciones */}
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label htmlFor="fp-observaciones" className="text-sm font-semibold text-oscuro">
              Observaciones
            </label>
            <span className="text-xs text-gris">{campos.observaciones.length}/500</span>
          </div>
          <textarea
            id="fp-observaciones"
            rows={3}
            maxLength={500}
            className="campo min-h-[88px] resize-y"
            value={campos.observaciones}
            onChange={(e) => set("observaciones", e.target.value)}
            placeholder="Notas operativas, firmas pendientes, estado de gestión, aclaraciones…"
          />
        </div>

        {/* Confirmación de eliminación (solo edición) */}
        {editando && confirmandoBaja && (
          <div className="aviso aviso-error space-y-3">
            <p className="font-medium">{T.avisoEliminar}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="boton" disabled={enviando} onClick={borrar}>
                {enviando ? T.eliminando : T.confirmarEliminar}
              </button>
              <button
                type="button"
                className="boton-sec"
                disabled={enviando}
                onClick={() => setConfirmandoBaja(false)}
              >
                {T.cancelar}
              </button>
            </div>
          </div>
        )}

        {/* Pie de acciones */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-linea-suave pt-4">
          <div>
            {editando && !confirmandoBaja && (
              <button
                type="button"
                className="enlace-accion text-sm font-semibold text-error hover:underline"
                disabled={enviando}
                onClick={() => setConfirmandoBaja(true)}
              >
                {T.eliminar}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              className="boton-sec"
              disabled={enviando}
              onClick={() => dialogoRef.current?.close()}
            >
              {T.cancelar}
            </button>
            <button type="submit" className="boton" disabled={enviando}>
              {enviando ? T.guardando : editando ? T.guardarCambios : T.guardar}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
